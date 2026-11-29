// Mutaciones sobre Firestore. Todas las escrituras definitivas pasan por aquí.

import {
  doc, collection, setDoc, updateDoc, deleteDoc, addDoc, getDoc, runTransaction, writeBatch, serverTimestamp,
} from 'https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js';
import { getDb } from './db.js';
import { codificar } from './core/firestore-codec.js';
import { newId, normalizarConfig, LigaError, validarNombreJugador, validarInscripcion, prepararPartido, idJugador, idPartido, normalizarLugares, validarPerfil } from './core/model.js';
import { canAddMatch, generarRoundRobin, generarPlayoffs, tieneDependientes, crucesPlayoffsAbiertos, pendientes } from './core/fixtures.js';
import { validarDesafio, puedeAceptar, quienCancela } from './core/desafios.js';
import { computeStandings } from './core/standings.js';
import { formatScore } from './core/scoring.js';
import { partidosEntre } from './core/stats.js';

function ahoraIso() {
  return new Date().toISOString();
}

// Firestore no admite listas anidadas (sets, jornadas del calendario): se codifican al escribir
// y db.js las decodifica al leer. Ver core/firestore-codec.js.
const paraFirestore = codificar;

function entradaHistorial(batchOrTx, db, accion, detalle, actor) {
  const ref = doc(collection(db, 'historial'));
  batchOrTx.set(ref, { accion, detalle, actor: actor || '—', fecha: ahoraIso(), creadoEn: serverTimestamp() });
}

function nombre(liga, id) {
  const j = (liga.jugadores || []).find((x) => x.id === id);
  return j ? j.nombre : id;
}

function descripcionPartido(liga, p) {
  return `${nombre(liga, p.jugador1)} vs ${nombre(liga, p.jugador2)} · ${formatScore(p)} · ${p.fecha}`;
}

// ---------- Configuración ----------

export async function guardarConfig(liga, cambios, actor) {
  const db = getDb();
  const nueva = normalizarConfig({ ...liga.config, ...cambios, configurada: true });
  // Si cambia el formato de liga a uno con tope, verificar que no se viole.
  const batch = writeBatch(db);
  const { updatedAt, updatedBy, ...resto } = nueva;
  batch.set(doc(db, 'liga', 'config'), paraFirestore({ ...resto, updatedAt: ahoraIso(), updatedBy: actor || null }));
  entradaHistorial(batch, db, 'config', 'Configuración actualizada', actor);
  await batch.commit();
  return nueva;
}

export async function guardarPin(pin, actor) {
  const db = getDb();
  const limpio = String(pin || '').trim();
  if (limpio.length < 4 || limpio.length > 20) throw new LigaError('El PIN debe tener entre 4 y 20 caracteres.');
  const batch = writeBatch(db);
  batch.set(doc(db, 'privado', 'acceso'), { pin: limpio, actualizadoEn: ahoraIso() }, { merge: true });
  entradaHistorial(batch, db, 'pin', 'PIN de la liga actualizado', actor);
  await batch.commit();
}

// ---------- Jugadores ----------

export async function agregarJugador(liga, nombreNuevo, actor) {
  const db = getDb();
  const v = validarNombreJugador(nombreNuevo, liga.jugadores);
  if (!v.ok) throw new LigaError(v.motivo);
  const id = idJugador(v.nombre);
  await runTransaction(db, async (tx) => {
    const ref = doc(db, 'jugadores', id);
    const existente = await tx.get(ref);
    if (existente.exists()) throw new LigaError(`Ya existe un jugador llamado ${existente.data().nombre}.`);
    tx.set(ref, { nombre: v.nombre, activo: true, creadoEn: ahoraIso() });
    entradaHistorial(tx, db, 'jugador', `Jugador agregado: ${v.nombre}`, actor);
  });
  return id;
}

export async function renombrarJugador(liga, id, nombreNuevo, actor) {
  const db = getDb();
  const v = validarNombreJugador(nombreNuevo, liga.jugadores, id);
  if (!v.ok) throw new LigaError(v.motivo);
  const anterior = nombre(liga, id);
  const batch = writeBatch(db);
  batch.update(doc(db, 'jugadores', id), { nombre: v.nombre });
  entradaHistorial(batch, db, 'jugador', `Jugador renombrado: ${anterior} → ${v.nombre}`, actor);
  await batch.commit();
}

export async function setJugadorActivo(liga, id, activo, actor) {
  const db = getDb();
  const batch = writeBatch(db);
  batch.update(doc(db, 'jugadores', id), { activo: Boolean(activo) });
  entradaHistorial(batch, db, 'jugador', `${nombre(liga, id)} ${activo ? 'reactivado' : 'marcado como retirado'}`, actor);
  await batch.commit();
}

export async function eliminarJugador(liga, id, actor) {
  const db = getDb();
  const tiene = (liga.partidos || []).some((m) => m.jugador1 === id || m.jugador2 === id);
  if (tiene) throw new LigaError('No se puede eliminar un jugador con partidos registrados. Márcalo como retirado.');
  const batch = writeBatch(db);
  batch.delete(doc(db, 'jugadores', id));
  entradaHistorial(batch, db, 'jugador', `Jugador eliminado: ${nombre(liga, id)}`, actor);
  await batch.commit();
}

// ---------- Inscripciones ----------

export async function enviarInscripcion(liga, datos, pin, uid) {
  const db = getDb();
  const v = validarInscripcion(datos, liga ? liga.jugadores : []);
  if (!v.ok) throw new LigaError(v.motivo);
  const limpio = String(pin || '').trim();
  if (!limpio) throw new LigaError('Ingresa el PIN de la liga.');
  const registro = {
    ...v.datos,
    estado: 'pendiente',
    enviadoPorUid: uid,
    pin: limpio,
    creadoEn: serverTimestamp(),
  };
  const ref = await addDoc(collection(db, 'inscripciones'), registro);
  return ref.id;
}

export async function aprobarInscripcion(liga, inscripcion, nombreFinal, actor) {
  const db = getDb();
  const v = validarNombreJugador(nombreFinal, liga.jugadores);
  if (!v.ok) throw new LigaError(v.motivo);
  const idNuevo = idJugador(v.nombre);
  await runTransaction(db, async (tx) => {
    const ref = doc(db, 'inscripciones', inscripcion.id);
    const s = await tx.get(ref);
    if (!s.exists()) throw new LigaError('La inscripción ya no existe.');
    if (s.data().estado !== 'pendiente') throw new LigaError('Esta inscripción ya fue resuelta por otra persona.');
    const refJugador = doc(db, 'jugadores', idNuevo);
    const yaExiste = await tx.get(refJugador);
    if (yaExiste.exists()) throw new LigaError(`Ya existe un jugador llamado ${yaExiste.data().nombre}. Usa "Editar nombre y aprobar".`);
    tx.set(refJugador, {
      nombre: v.nombre,
      activo: true,
      creadoEn: ahoraIso(),
      origen: 'inscripcion',
      inscripcionId: inscripcion.id,
      contacto: inscripcion.contacto || '',
    });
    tx.update(ref, { estado: 'aprobada', resueltoPor: actor || null, resueltoEn: ahoraIso(), jugadorId: idNuevo, nombreFinal: v.nombre, pin: '' });
    entradaHistorial(tx, db, 'inscripcion', `Inscripción aprobada: ${v.nombre}${v.nombre !== inscripcion.nombre ? ` (se inscribió como ${inscripcion.nombre})` : ''}`, actor);
  });
  return idNuevo;
}

export async function rechazarInscripcion(inscripcion, motivo, actor) {
  const db = getDb();
  await runTransaction(db, async (tx) => {
    const ref = doc(db, 'inscripciones', inscripcion.id);
    const s = await tx.get(ref);
    if (!s.exists()) throw new LigaError('La inscripción ya no existe.');
    if (s.data().estado !== 'pendiente') throw new LigaError('Esta inscripción ya fue resuelta por otra persona.');
    tx.update(ref, { estado: 'rechazada', resueltoPor: actor || null, resueltoEn: ahoraIso(), motivoRechazo: String(motivo || '').slice(0, 200), pin: '' });
    entradaHistorial(tx, db, 'inscripcion', `Inscripción rechazada: ${inscripcion.nombre}${motivo ? ` (${motivo})` : ''}`, actor);
  });
}

// ---------- Partidos ----------

function verificarCruce(liga, partido, excluirId = null) {
  if (partido.fase === 'playoffs') {
    const abiertos = crucesPlayoffsAbiertos({ ...liga, partidos: (liga.partidos || []).filter((m) => m.id !== excluirId) });
    const cruce = abiertos.find((c) => c.id === partido.llaveId);
    if (!cruce) throw new LigaError('Ese cruce de playoffs no está disponible.');
    const par = [cruce.jugador1, cruce.jugador2].sort().join('|');
    if ([partido.jugador1, partido.jugador2].sort().join('|') !== par) {
      throw new LigaError('Los jugadores no coinciden con el cruce de playoffs.');
    }
    return;
  }
  const c = canAddMatch(liga, partido.jugador1, partido.jugador2, { excluirId, permitirInactivos: Boolean(excluirId) });
  if (!c.ok) throw new LigaError(c.motivo);
}

export async function crearPartido(liga, datos, actor, extra = {}) {
  const db = getDb();
  const prep = prepararPartido(datos, liga.config);
  if (!prep.ok) throw new LigaError(prep.errores[0]);
  verificarCruce(liga, prep.partido);
  const id = idPartido(liga, prep.partido);
  const registro = {
    ...prep.partido,
    desafioId: prep.partido.desafioId || extra.desafioId || null,
    origen: extra.origen || 'admin',
    propuestaId: extra.propuestaId || null,
    ingresadoPor: actor || null,
    ingresadoEn: ahoraIso(),
    editadoPor: null,
    editadoEn: null,
  };
  await runTransaction(db, async (tx) => {
    const ref = doc(db, 'partidos', id);
    const existente = await tx.get(ref);
    if (existente.exists()) throw new LigaError(MENSAJE_PARTIDO_DUPLICADO);
    // Si el resultado corresponde a un partido acordado, el desafío pasa a "jugado".
    let refDesafio = null;
    if (registro.desafioId) {
      refDesafio = doc(db, 'desafios', registro.desafioId);
      const sd = await tx.get(refDesafio);
      if (!sd.exists() || !['abierto', 'acordado'].includes(sd.data().estado)) refDesafio = null;
    }
    tx.set(ref, paraFirestore(registro));
    if (refDesafio) tx.update(refDesafio, { estado: 'jugado', partidoId: id, jugadoEn: ahoraIso() });
    entradaHistorial(tx, db, 'partido', `Resultado ingresado: ${descripcionPartido(liga, registro)}`, actor);
  });
  return id;
}

const MENSAJE_PARTIDO_DUPLICADO = 'Ese partido ya está registrado (mismos jugadores y, en liga libre, misma fecha y marcador). Revisa Resultados.';

export async function editarPartido(liga, id, datos, actor) {
  const db = getDb();
  const existente = (liga.partidos || []).find((m) => m.id === id);
  if (!existente) throw new LigaError('Este partido ya no existe.');
  const prep = prepararPartido({ ...datos, fase: existente.fase, llaveId: existente.llaveId }, liga.config);
  if (!prep.ok) throw new LigaError(prep.errores[0]);
  if (existente.fase === 'playoffs') {
    const mismoPar = [existente.jugador1, existente.jugador2].sort().join('|') === [prep.partido.jugador1, prep.partido.jugador2].sort().join('|');
    if (!mismoPar) throw new LigaError('En playoffs no se pueden cambiar los jugadores del cruce.');
    if (prep.partido.ganador !== existente.ganador && tieneDependientes(liga, existente.llaveId)) {
      throw new LigaError('No se puede cambiar el ganador: ya se jugó la ronda siguiente.');
    }
  } else {
    verificarCruce(liga, prep.partido, id);
  }
  const batch = writeBatch(db);
  batch.update(doc(db, 'partidos', id), paraFirestore({ ...prep.partido, editadoPor: actor || null, editadoEn: ahoraIso() }));
  entradaHistorial(batch, db, 'partido', `Resultado editado: ${descripcionPartido(liga, existente)} → ${formatScore(prep.partido)}`, actor);
  await batch.commit();
}

export async function eliminarPartido(liga, id, actor) {
  const db = getDb();
  const existente = (liga.partidos || []).find((m) => m.id === id);
  if (!existente) throw new LigaError('Este partido ya no existe.');
  if (existente.fase === 'playoffs' && tieneDependientes(liga, existente.llaveId)) {
    throw new LigaError('Primero elimina el partido de la ronda siguiente.');
  }
  const batch = writeBatch(db);
  batch.delete(doc(db, 'partidos', id));
  entradaHistorial(batch, db, 'partido', `Resultado eliminado: ${descripcionPartido(liga, existente)}`, actor);
  await batch.commit();
}

// ---------- Propuestas (jugadores) ----------

export async function enviarPropuesta(liga, datos, uid, enviadoComo) {
  const db = getDb();
  const prep = prepararPartido(datos, liga.config);
  if (!prep.ok) throw new LigaError(prep.errores[0]);
  verificarCruce(liga, prep.partido);
  if (![prep.partido.jugador1, prep.partido.jugador2].includes(enviadoComo)) throw new LigaError('Solo puedes cargar resultados de tus propios partidos.');
  const registro = {
    ...prep.partido,
    estadoPropuesta: 'pendiente',
    enviadoPorUid: uid,
    enviadoComo,
    creadoEn: serverTimestamp(),
  };
  const ref = await addDoc(collection(db, 'propuestas'), paraFirestore(registro));
  return ref.id;
}

export async function aprobarPropuesta(liga, propuesta, datosFinales, actor) {
  const db = getDb();
  const prep = prepararPartido(datosFinales, liga.config);
  if (!prep.ok) throw new LigaError(prep.errores[0]);
  verificarCruce(liga, prep.partido);
  const idNuevo = idPartido(liga, prep.partido);
  await runTransaction(db, async (tx) => {
    const ref = doc(db, 'propuestas', propuesta.id);
    const s = await tx.get(ref);
    if (!s.exists()) throw new LigaError('La propuesta ya no existe.');
    if (s.data().estadoPropuesta !== 'pendiente') throw new LigaError('Esta propuesta ya fue resuelta por otra persona.');
    const refPartido = doc(db, 'partidos', idNuevo);
    const yaExiste = await tx.get(refPartido);
    if (yaExiste.exists()) throw new LigaError(MENSAJE_PARTIDO_DUPLICADO);
    // Si el resultado viene de un partido acordado, el desafío pasa a "jugado" en la misma transacción.
    const desafioId = propuesta.desafioId || prep.partido.desafioId || null;
    let refDesafio = null;
    if (desafioId) {
      refDesafio = doc(db, 'desafios', desafioId);
      const sd = await tx.get(refDesafio);
      if (!sd.exists() || !['abierto', 'acordado'].includes(sd.data().estado)) refDesafio = null;
    }
    tx.set(refPartido, paraFirestore({
      ...prep.partido,
      desafioId,
      origen: 'propuesta',
      propuestaId: propuesta.id,
      ingresadoPor: actor || null,
      ingresadoEn: ahoraIso(),
      editadoPor: null,
      editadoEn: null,
      enviadoComo: propuesta.enviadoComo || null,
    }));
    if (refDesafio) tx.update(refDesafio, { estado: 'jugado', partidoId: idNuevo, propuestaId: propuesta.id, jugadoEn: ahoraIso() });
    tx.update(ref, { estadoPropuesta: 'aprobada', resueltoPor: actor || null, resueltoEn: ahoraIso(), partidoId: idNuevo, pin: '' });
    entradaHistorial(tx, db, 'propuesta', `Propuesta aprobada: ${descripcionPartido(liga, prep.partido)}`, actor);
  });
  return idNuevo;
}

export async function rechazarPropuesta(liga, propuesta, motivo, actor) {
  const db = getDb();
  await runTransaction(db, async (tx) => {
    const ref = doc(db, 'propuestas', propuesta.id);
    const s = await tx.get(ref);
    if (!s.exists()) throw new LigaError('La propuesta ya no existe.');
    if (s.data().estadoPropuesta !== 'pendiente') throw new LigaError('Esta propuesta ya fue resuelta por otra persona.');
    tx.update(ref, { estadoPropuesta: 'rechazada', resueltoPor: actor || null, resueltoEn: ahoraIso(), motivoRechazo: String(motivo || '').slice(0, 200), pin: '' });
    entradaHistorial(tx, db, 'propuesta', `Propuesta rechazada: ${descripcionPartido(liga, propuesta)}${motivo ? ` (${motivo})` : ''}`, actor);
  });
}

export async function eliminarPropuesta(propuesta) {
  const db = getDb();
  await deleteDoc(doc(db, 'propuestas', propuesta.id));
}

// ---------- Partidos a convenir (desafíos) ----------

/**
 * Guarda el PIN validado para este navegador. Las reglas rechazan la escritura si el PIN no coincide,
 * por lo que un `permission-denied` aquí significa PIN incorrecto.
 */
/** Deja constancia de que este navegador conoce el PIN de la liga (paso previo a crear la clave personal). */
export async function guardarAccesoPin(uid, pin) {
  const db = getDb();
  const limpio = String(pin || '').trim();
  if (!limpio) throw new LigaError('Ingresa el PIN de la liga.');
  await setDoc(doc(db, 'accesosJugador', uid), { pin: limpio, jugadorId: '', claveHash: '', creadoEn: serverTimestamp() });
}

/** Identifica este navegador como un jugador. Las reglas lo aceptan solo si la huella coincide con su clave vigente. */
export async function guardarAccesoClave(uid, jugadorId, claveHash) {
  const db = getDb();
  await setDoc(doc(db, 'accesosJugador', uid), { pin: '', jugadorId, claveHash, creadoEn: serverTimestamp() });
}

export async function borrarAccesoJugador(uid) {
  await deleteDoc(doc(getDb(), 'accesosJugador', uid));
}

/** Crea o cambia la clave personal de un jugador (solo se guarda su huella). */
export async function guardarClaveJugador(jugadorId, claveHash) {
  const db = getDb();
  await setDoc(doc(db, 'clavesJugador', jugadorId), { hash: claveHash, creadoEn: serverTimestamp() });
}

/** Marca públicamente que el jugador ya tiene clave, conservando su foto. */
export async function marcarConClave(jugadorId, foto) {
  const db = getDb();
  await setDoc(doc(db, 'perfiles', jugadorId), { foto: foto || null, conClave: true, actualizadoEn: serverTimestamp() });
}

/** Administración: borra la clave de un jugador para que pueda crear una nueva con el PIN de la liga. */
export async function reiniciarClaveJugador(liga, jugadorId, actor) {
  const db = getDb();
  const batch = writeBatch(db);
  batch.delete(doc(db, 'clavesJugador', jugadorId));
  batch.set(doc(db, 'perfiles', jugadorId), { conClave: false }, { merge: true });
  entradaHistorial(batch, db, 'jugador', `Clave personal reiniciada: ${nombre(liga, jugadorId)}`, actor);
  await batch.commit();
}

export async function crearDesafio(liga, datos, uid) {
  const db = getDb();
  const v = validarDesafio(datos, liga);
  if (!v.ok) throw new LigaError(v.motivo);
  const registro = {
    ...v.desafio,
    creadoPorUid: uid,
    estado: 'abierto',
    creadoEn: serverTimestamp(),
  };
  const ref = await addDoc(collection(db, 'desafios'), registro);
  return ref.id;
}

export async function aceptarDesafio(liga, desafio, jugadorId, uid) {
  const db = getDb();
  const v = puedeAceptar(desafio, jugadorId, liga);
  if (!v.ok) throw new LigaError(v.motivo);
  await runTransaction(db, async (tx) => {
    const ref = doc(db, 'desafios', desafio.id);
    const s = await tx.get(ref);
    if (!s.exists()) throw new LigaError('Este desafío ya no existe.');
    if (s.data().estado !== 'abierto') throw new LigaError('Alguien aceptó este desafío antes que tú.');
    tx.update(ref, { estado: 'acordado', aceptadoPorId: jugadorId, aceptadoPorUid: uid, aceptadoEn: serverTimestamp() });
  });
}

/** Cancela un desafío. Como jugador: `quien` es 'creador' o 'rival'; como administrador: 'admin'. */
export async function cancelarDesafio(liga, desafio, quien, jugadorId, motivo, actor = null) {
  const db = getDb();
  if (quien !== 'admin' && quienCancela(desafio, jugadorId) !== quien) throw new LigaError('No puedes cancelar este desafío.');
  const motivoLimpio = String(motivo || '').trim().slice(0, 200);
  if (quien === 'admin') {
    const batch = writeBatch(db);
    batch.update(doc(db, 'desafios', desafio.id), { estado: 'cancelado', canceladoPor: 'admin', canceladoEn: ahoraIso(), motivoCancel: motivoLimpio });
    entradaHistorial(batch, db, 'desafio', `Desafío cancelado: ${nombre(liga, desafio.creadorId)}${desafio.aceptadoPorId ? ` vs ${nombre(liga, desafio.aceptadoPorId)}` : ''} · ${desafio.fecha}${motivoLimpio ? ` (${motivoLimpio})` : ''}`, actor);
    await batch.commit();
    return;
  }
  await runTransaction(db, async (tx) => {
    const ref = doc(db, 'desafios', desafio.id);
    const s = await tx.get(ref);
    if (!s.exists()) throw new LigaError('Este desafío ya no existe.');
    if (!['abierto', 'acordado'].includes(s.data().estado)) throw new LigaError('Este desafío ya fue resuelto.');
    tx.update(ref, { estado: 'cancelado', canceladoPor: quien, canceladoEn: serverTimestamp(), motivoCancel: motivoLimpio });
  });
}

/** Guarda la foto (pública) y el correo (privado) del jugador que entró con su clave. */
export async function guardarPerfil(jugadorId, datos) {
  const db = getDb();
  const v = validarPerfil(datos);
  if (!v.ok) throw new LigaError(v.motivo);
  const batch = writeBatch(db);
  batch.set(doc(db, 'perfiles', jugadorId), { foto: v.perfil.foto, conClave: true, actualizadoEn: serverTimestamp() });
  batch.set(doc(db, 'contactos', jugadorId), { email: v.perfil.email, actualizadoEn: serverTimestamp() });
  await batch.commit();
  return v.perfil;
}

export async function guardarLugares(liga, lugares, actor) {
  return guardarConfig(liga, { lugares: normalizarLugares(lugares) }, actor);
}

// ---------- Calendario y playoffs ----------

export async function generarCalendario(liga, actor) {
  const db = getDb();
  const activos = (liga.jugadores || []).filter((j) => j.activo !== false);
  if (activos.length < 2) throw new LigaError('Se necesitan al menos 2 jugadores activos.');
  const vueltas = liga.config.formatoLiga.startsWith('rr2') ? 2 : 1;
  const ids = activos.map((j) => j.id);
  // Mezcla aleatoria para que el orden de jornadas no dependa del alfabeto.
  for (let i = ids.length - 1; i > 0; i--) {
    const k = Math.floor(Math.random() * (i + 1));
    [ids[i], ids[k]] = [ids[k], ids[i]];
  }
  const cal = generarRoundRobin(ids, vueltas);
  const calendario = { generadoEn: ahoraIso(), jugadores: cal.jugadores, jornadas: cal.jornadas, libres: cal.libres };
  const batch = writeBatch(db);
  batch.set(doc(db, 'liga', 'config'), paraFirestore({ calendario, updatedAt: ahoraIso(), updatedBy: actor || null }), { merge: true });
  entradaHistorial(batch, db, 'calendario', `Calendario generado: ${cal.jornadas.length} jornadas, ${ids.length} jugadores`, actor);
  await batch.commit();
  return calendario;
}

export async function borrarCalendario(actor) {
  const db = getDb();
  const batch = writeBatch(db);
  batch.update(doc(db, 'liga', 'config'), { calendario: null, updatedAt: ahoraIso(), updatedBy: actor || null });
  entradaHistorial(batch, db, 'calendario', 'Calendario eliminado', actor);
  await batch.commit();
}

export async function generarLlavePlayoffs(liga, actor) {
  const db = getDb();
  if (!liga.config.formatoLiga.endsWith('_playoffs')) throw new LigaError('El formato de liga no incluye playoffs.');
  if ((liga.partidos || []).some((m) => m.fase === 'playoffs')) throw new LigaError('Ya hay partidos de playoffs registrados. Elimínalos antes de regenerar la llave.');
  const tabla = computeStandings(liga).filter((f) => f.activo);
  const po = generarPlayoffs(tabla, { clasificados: liga.config.playoffs.clasificados, tercerPuesto: liga.config.playoffs.tercerPuesto, ahora: ahoraIso() });
  const batch = writeBatch(db);
  batch.set(doc(db, 'playoffs', 'actual'), paraFirestore(po));
  entradaHistorial(batch, db, 'playoffs', `Llave de playoffs generada con ${po.clasificados} clasificados`, actor);
  await batch.commit();
  return po;
}

export async function borrarLlavePlayoffs(liga, actor) {
  const db = getDb();
  if ((liga.partidos || []).some((m) => m.fase === 'playoffs')) throw new LigaError('Hay partidos de playoffs registrados. Elimínalos primero.');
  const batch = writeBatch(db);
  batch.delete(doc(db, 'playoffs', 'actual'));
  entradaHistorial(batch, db, 'playoffs', 'Llave de playoffs eliminada', actor);
  await batch.commit();
}

// ---------- Administradores ----------

export async function aprobarSolicitudAdmin(solicitud, actor) {
  const db = getDb();
  const batch = writeBatch(db);
  batch.set(doc(db, 'admins', solicitud.id), { email: solicitud.email, nombre: solicitud.nombre, creadoEn: serverTimestamp(), creadoPor: actor || null });
  batch.delete(doc(db, 'solicitudesAdmin', solicitud.id));
  entradaHistorial(batch, db, 'admin', `Administrador agregado: ${solicitud.nombre} (${solicitud.email})`, actor);
  await batch.commit();
}

export async function rechazarSolicitudAdmin(solicitud, actor) {
  const db = getDb();
  const batch = writeBatch(db);
  batch.delete(doc(db, 'solicitudesAdmin', solicitud.id));
  entradaHistorial(batch, db, 'admin', `Solicitud de administrador rechazada: ${solicitud.email}`, actor);
  await batch.commit();
}

export async function quitarAdmin(admin, actor, uidActual) {
  const db = getDb();
  if (admin.id === uidActual) throw new LigaError('No puedes quitarte a ti mismo.');
  const batch = writeBatch(db);
  batch.delete(doc(db, 'admins', admin.id));
  entradaHistorial(batch, db, 'admin', `Administrador quitado: ${admin.nombre || admin.email}`, actor);
  await batch.commit();
}

// ---------- Respaldo ----------

export function exportarLiga(liga, extras = {}) {
  return JSON.stringify({ exportadoEn: ahoraIso(), ...liga, ...extras }, null, 2);
}

export { pendientes, partidosEntre, getDoc, updateDoc, setDoc };
