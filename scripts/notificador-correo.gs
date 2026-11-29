// Notificador por correo de la liga de tenis.
//
// Se ejecuta en Google Apps Script (script.google.com) con la cuenta del propietario del proyecto Firebase.
// Cada cierto tiempo revisa en Firestore las inscripciones y los resultados pendientes que todavía no
// se han avisado, envía un correo al administrador con el resumen y marca cada documento como avisado.
//
// No expone ningún punto de entrada público: lee Firestore con el permiso de tu propia cuenta de Google
// (que es propietaria del proyecto), por lo que nadie puede provocar envíos desde fuera.
//
// Instalación: ver README.md, sección "Avisos por correo".

var PROYECTO = 'liga-tenis-arcilla';
// Destinatarios: todos los administradores registrados en la colección `admins`.
// Si por algún motivo no se pudiera leer la colección, se usa este correo de respaldo.
var CORREO_RESPALDO = 'nicolas.ayala@ug.uchile.cl';
var URL_ADMIN = 'https://nicoayalageo.github.io/liga-tenis/admin.html';
var ASUNTO = 'Liga de tenis: hay novedades por aprobar';

var BASE = 'https://firestore.googleapis.com/v1/projects/' + PROYECTO + '/databases/(default)/documents';

function revisarPendientes() {
  var inscripciones = pendientesSinAviso_('inscripciones', 'estado');
  var propuestas = pendientesSinAviso_('propuestas', 'estadoPropuesta');
  var desafiosAbiertos = pendientesSinAviso_('desafios', 'estado', 'abierto');
  // El acuerdo lleva su propia marca: el desafío ya quedó avisado cuando estaba abierto.
  var desafiosAcordados = pendientesSinAviso_('desafios', 'estado', 'acordado', 'avisadoAcordado');
  if (desafiosAbiertos.length || desafiosAcordados.length) avisarDesafios_(desafiosAbiertos, desafiosAcordados);
  if (inscripciones.length === 0 && propuestas.length === 0) return;

  var jugadores = nombresJugadores_();
  var lineas = [];

  if (inscripciones.length) {
    lineas.push(inscripciones.length === 1 ? 'Nueva inscripción:' : 'Nuevas inscripciones (' + inscripciones.length + '):');
    inscripciones.forEach(function (d) {
      var f = d.campos;
      var linea = '  - ' + f.nombre;
      if (f.contacto) linea += ' · ' + f.contacto;
      if (f.mensaje) linea += ' · "' + f.mensaje + '"';
      lineas.push(linea);
    });
    lineas.push('');
  }

  if (propuestas.length) {
    lineas.push(propuestas.length === 1 ? 'Nuevo resultado por aprobar:' : 'Nuevos resultados por aprobar (' + propuestas.length + '):');
    propuestas.forEach(function (d) {
      var f = d.campos;
      var j1 = jugadores[f.jugador1] || f.jugador1;
      var j2 = jugadores[f.jugador2] || f.jugador2;
      lineas.push('  - ' + j1 + ' vs ' + j2 + ' · ' + marcador_(f) + ' · ' + (f.fecha || ''));
    });
    lineas.push('');
  }

  lineas.push('Apruébalos o recházalos en: ' + URL_ADMIN);
  var destinatarios = correosAdmins_();
  MailApp.sendEmail({ to: destinatarios.join(','), subject: ASUNTO, body: lineas.join('\n') });

  inscripciones.concat(propuestas).forEach(function (d) { marcarAvisado_(d.nombre); });
}

// ---------- Partidos a convenir ----------

var ASUNTO_DESAFIOS = 'Liga de tenis: partidos por jugar';
var URL_PUBLICA = URL_ADMIN.replace(/admin\.html$/, 'index.html#por-jugar');

function pareceCorreo_(s) {
  return typeof s === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim());
}

function cuandoDonde_(f, lugares) {
  var lugar = !f.lugarId || f.lugarId === 'convenir' ? 'a convenir' : (lugares[f.lugarId] || 'lugar por definir');
  if (f.canchaReservada) lugar += ' (cancha reservada)';
  var hora = f.hora ? ' ' + f.hora + (f.horaFlexible ? ' (aprox.)' : '') : ', hora a convenir';
  return (f.fecha || '') + hora + ' · ' + lugar;
}

/** Correo de un jugador: el que guardó en "Mi perfil" o, si no, su contacto de inscripción cuando es un correo. */
function correoJugador_(jugadores, correos, id) {
  if (correos[id]) return correos[id];
  var j = jugadores[id];
  return j && pareceCorreo_(j.contacto) ? j.contacto.trim() : null;
}

function enviarA_(correo, asunto, cuerpo) {
  if (!correo) return;
  try { MailApp.sendEmail({ to: correo, subject: asunto, body: cuerpo }); } catch (e) { Logger.log('No se pudo enviar a ' + correo + ': ' + e); }
}

/**
 * Avisa de los desafíos nuevos y acordados:
 * - resumen a los administradores;
 * - en un desafío directo, al jugador desafiado;
 * - al acordarse, a los dos jugadores (desafiador y desafiado).
 * Marca cada documento como avisado (los acordados, con una marca aparte).
 */
function avisarDesafios_(abiertos, acordados) {
  var jugadores = datosJugadores_();
  var correos = correosJugadores_();
  var lugares = lugaresLiga_();
  var nombre = function (id) { return (jugadores[id] && jugadores[id].nombre) || id || '—'; };
  var admins = correosAdmins_();
  var lineas = [];

  if (abiertos.length) {
    lineas.push(abiertos.length === 1 ? 'Nuevo partido propuesto:' : 'Nuevos partidos propuestos (' + abiertos.length + '):');
    abiertos.forEach(function (d) {
      var f = d.campos;
      var quien = f.tipo === 'directo' ? nombre(f.creadorId) + ' desafía a ' + nombre(f.rivalId) : nombre(f.creadorId) + ' busca rival';
      lineas.push('  - ' + quien + ' · ' + cuandoDonde_(f, lugares) + (f.nota ? ' · "' + f.nota + '"' : ''));
    });
    lineas.push('');
  }

  if (acordados.length) {
    lineas.push(acordados.length === 1 ? 'Partido acordado:' : 'Partidos acordados (' + acordados.length + '):');
    acordados.forEach(function (d) {
      var f = d.campos;
      lineas.push('  - ' + nombre(f.creadorId) + ' vs ' + nombre(f.aceptadoPorId) + ' · ' + cuandoDonde_(f, lugares));
    });
    lineas.push('');
  }
  lineas.push('Ver todos en: ' + URL_PUBLICA);
  enviarA_(admins.join(','), ASUNTO_DESAFIOS, lineas.join('\n'));

  // Desafío directo: aviso al jugador desafiado.
  abiertos.forEach(function (d) {
    var f = d.campos;
    if (f.tipo !== 'directo' || !f.rivalId) return;
    var cuerpo = [
      'Hola ' + nombre(f.rivalId) + ',',
      '',
      nombre(f.creadorId) + ' te desafió a jugar: ' + cuandoDonde_(f, lugares) + '.',
      f.nota ? 'Dice: "' + f.nota + '"' : '',
      '',
      'Acepta (o propón otro horario) en ' + URL_PUBLICA,
    ].join('\n');
    enviarA_(correoJugador_(jugadores, correos, f.rivalId), 'Liga de tenis: ' + nombre(f.creadorId) + ' te desafió', cuerpo);
  });

  // Partido acordado: aviso a los dos jugadores.
  acordados.forEach(function (d) {
    var f = d.campos;
    var pares = [[f.creadorId, f.aceptadoPorId, ' aceptó tu partido'], [f.aceptadoPorId, f.creadorId, ': partido confirmado']];
    pares.forEach(function (par) {
      var yo = par[0];
      var otro = par[1];
      var cuerpo = [
        'Hola ' + nombre(yo) + ',',
        '',
        'Partido acordado con ' + nombre(otro) + ': ' + cuandoDonde_(f, lugares) + '.',
        f.nota ? 'Nota: "' + f.nota + '"' : '',
        '',
        'Cuando jueguen, carguen el resultado desde la tarjeta del partido en ' + URL_PUBLICA,
        'Si no pueden, cualquiera de los dos lo cancela desde la misma tarjeta.',
      ].join('\n');
      enviarA_(correoJugador_(jugadores, correos, yo), 'Liga de tenis: ' + nombre(otro) + par[2], cuerpo);
    });
  });

  abiertos.forEach(function (d) { marcarAvisado_(d.nombre); });
  acordados.forEach(function (d) { marcarAvisado_(d.nombre, 'avisadoAcordado'); });
}

/** Correos guardados en "Mi perfil": { jugadorId: email }. La colección es privada; el script la lee como propietario. */
function correosJugadores_() {
  var resp = UrlFetchApp.fetch(BASE + '/contactos?pageSize=300', { headers: cabeceras_(), muteHttpExceptions: true });
  var mapa = {};
  if (resp.getResponseCode() !== 200) return mapa;
  var datos = JSON.parse(resp.getContentText());
  (datos.documents || []).forEach(function (d) {
    var email = aPlano_(d.fields || {}).email;
    if (pareceCorreo_(email)) mapa[d.name.split('/').pop()] = email.trim();
  });
  return mapa;
}

function datosJugadores_() {
  var resp = UrlFetchApp.fetch(BASE + '/jugadores?pageSize=300', { headers: cabeceras_(), muteHttpExceptions: true });
  var mapa = {};
  if (resp.getResponseCode() !== 200) return mapa;
  var datos = JSON.parse(resp.getContentText());
  (datos.documents || []).forEach(function (d) {
    var id = d.name.split('/').pop();
    var f = aPlano_(d.fields || {});
    mapa[id] = { nombre: f.nombre || id, contacto: f.contacto || '' };
  });
  return mapa;
}

function lugaresLiga_() {
  var resp = UrlFetchApp.fetch(BASE + '/liga/config', { headers: cabeceras_(), muteHttpExceptions: true });
  var mapa = {};
  if (resp.getResponseCode() !== 200) return mapa;
  var cfg = aPlano_(JSON.parse(resp.getContentText()).fields || {});
  (cfg.lugares || []).forEach(function (l) { if (l && l.id) mapa[l.id] = l.nombre; });
  return mapa;
}

// ---------- Firestore ----------

function cabeceras_() {
  return { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() };
}

function pendientesSinAviso_(coleccion, campoEstado, valorEstado, campoAviso) {
  var cuerpo = {
    structuredQuery: {
      from: [{ collectionId: coleccion }],
      where: { fieldFilter: { field: { fieldPath: campoEstado }, op: 'EQUAL', value: { stringValue: valorEstado || 'pendiente' } } },
      limit: 50,
    },
  };
  var resp = UrlFetchApp.fetch(BASE + ':runQuery', {
    method: 'post',
    contentType: 'application/json',
    headers: cabeceras_(),
    payload: JSON.stringify(cuerpo),
    muteHttpExceptions: true,
  });
  if (resp.getResponseCode() !== 200) throw new Error('Firestore respondió ' + resp.getResponseCode() + ': ' + resp.getContentText());
  var filas = JSON.parse(resp.getContentText());
  var salida = [];
  filas.forEach(function (fila) {
    if (!fila.document) return;
    var campos = aPlano_(fila.document.fields || {});
    if (campos[campoAviso || 'avisado'] === true) return;
    salida.push({ nombre: fila.document.name, campos: campos });
  });
  return salida;
}

function nombresJugadores_() {
  var resp = UrlFetchApp.fetch(BASE + '/jugadores?pageSize=300', { headers: cabeceras_(), muteHttpExceptions: true });
  var mapa = {};
  if (resp.getResponseCode() !== 200) return mapa;
  var datos = JSON.parse(resp.getContentText());
  (datos.documents || []).forEach(function (d) {
    var id = d.name.split('/').pop();
    mapa[id] = aPlano_(d.fields || {}).nombre || id;
  });
  return mapa;
}

function correosAdmins_() {
  var resp = UrlFetchApp.fetch(BASE + '/admins?pageSize=50', { headers: cabeceras_(), muteHttpExceptions: true });
  var correos = [];
  if (resp.getResponseCode() === 200) {
    var datos = JSON.parse(resp.getContentText());
    (datos.documents || []).forEach(function (d) {
      var email = aPlano_(d.fields || {}).email;
      if (email && correos.indexOf(email) === -1) correos.push(email);
    });
  }
  return correos.length ? correos : [CORREO_RESPALDO];
}

function marcarAvisado_(nombreDoc, campoAviso) {
  var campo = campoAviso || 'avisado';
  var campos = {};
  campos[campo] = { booleanValue: true };
  UrlFetchApp.fetch('https://firestore.googleapis.com/v1/' + nombreDoc + '?updateMask.fieldPaths=' + campo, {
    method: 'patch',
    contentType: 'application/json',
    headers: cabeceras_(),
    payload: JSON.stringify({ fields: campos }),
    muteHttpExceptions: true,
  });
}

// Convierte el formato de valores de la API REST de Firestore a objetos simples.
function aPlano_(fields) {
  var out = {};
  Object.keys(fields).forEach(function (k) { out[k] = valor_(fields[k]); });
  return out;
}

function valor_(v) {
  if (v.stringValue !== undefined) return v.stringValue;
  if (v.integerValue !== undefined) return Number(v.integerValue);
  if (v.doubleValue !== undefined) return v.doubleValue;
  if (v.booleanValue !== undefined) return v.booleanValue;
  if (v.timestampValue !== undefined) return v.timestampValue;
  if (v.nullValue !== undefined) return null;
  if (v.arrayValue) return (v.arrayValue.values || []).map(valor_);
  if (v.mapValue) return aPlano_(v.mapValue.fields || {});
  return null;
}

function marcador_(p) {
  var sets = (p.sets || []).map(function (s) {
    if (Array.isArray(s)) return s.join('-');
    if (s && typeof s === 'object' && Array.isArray(s._l)) return s._l.join('-'); // lista anidada envuelta (ver js/core/firestore-codec.js)
    return String(s);
  });
  var texto = sets.join(' ');
  if (p.estado === 'retiro') texto += ' (retiro)';
  if (p.estado === 'wo') texto = 'W.O.';
  return texto || '(sin marcador)';
}

// ---------- Instalación ----------

/** Ejecuta esta función una vez desde el editor para autorizar los permisos y crear el disparador. */
function instalar() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'revisarPendientes') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('revisarPendientes').timeBased().everyMinutes(10).create();
  revisarPendientes();
  Logger.log('Listo: se revisará cada 10 minutos y se avisará a: ' + correosAdmins_().join(', '));
}
