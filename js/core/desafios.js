// Desafíos: un jugador publica cuándo y dónde puede jugar (abierto a cualquiera o dirigido a un rival),
// otro lo acepta y el partido queda acordado. Al aprobarse el resultado, el desafío pasa a "jugado".
// Módulo puro: sin DOM ni Firebase.

import { canAddMatch, reunionesRequeridas } from './fixtures.js';
import { esFechaValida, hoyLocal, LUGAR_CONVENIR, nombreLugar } from './model.js';

export const TIPOS_DESAFIO = {
  abierto: { label: 'Abierto a cualquier rival', desc: 'Cualquier jugador con el que te falte jugar puede aceptarlo.' },
  directo: { label: 'Desafío a un rival', desc: 'Solo ese jugador puede aceptarlo.' },
};

export const ESTADOS_DESAFIO = {
  abierto: { label: 'Abierto', desc: 'Esperando rival.' },
  acordado: { label: 'Acordado', desc: 'Ambos confirmaron. Falta jugar y cargar el resultado.' },
  jugado: { label: 'Jugado', desc: 'El resultado fue aprobado.' },
  cancelado: { label: 'Cancelado', desc: 'Lo canceló uno de los jugadores o el administrador.' },
  vencido: { label: 'Vencido', desc: 'Pasó la fecha sin que nadie lo aceptara.' },
};

export function esHoraValida(s) {
  return typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
}

function jugador(liga, id) {
  return (liga.jugadores || []).find((j) => j.id === id) || null;
}

function nombre(liga, id) {
  const j = jugador(liga, id);
  return j ? j.nombre : '—';
}

/** Rivales activos con los que el jugador aún puede jugar según el formato de liga. */
export function rivalesElegibles(liga, jugadorId) {
  return (liga.jugadores || [])
    .filter((j) => j.activo !== false && j.id !== jugadorId)
    .filter((j) => canAddMatch(liga, jugadorId, j.id).ok)
    .map((j) => j.id);
}

/**
 * Normaliza y valida los datos del formulario de desafío.
 * datos: { tipo, creadorId, rivalId, fecha, hora, horaFlexible, lugarId, canchaReservada, nota }
 * Devuelve { ok, motivo, desafio } con el desafío listo para guardarse (sin id, estado ni auditoría).
 */
export function validarDesafio(datos, liga, hoy = hoyLocal()) {
  const d = datos || {};
  const config = (liga && liga.config) || {};
  const tipo = d.tipo === 'directo' ? 'directo' : 'abierto';
  const creador = jugador(liga, d.creadorId);
  if (!creador) return { ok: false, motivo: 'Elige quién eres.' };
  if (creador.activo === false) return { ok: false, motivo: `${creador.nombre} figura como retirado.` };

  let rivalId = null;
  if (tipo === 'directo') {
    const rival = jugador(liga, d.rivalId);
    if (!rival) return { ok: false, motivo: 'Elige a quién desafías.' };
    if (rival.id === creador.id) return { ok: false, motivo: 'No puedes desafiarte a ti mismo.' };
    const c = canAddMatch(liga, creador.id, rival.id);
    if (!c.ok) return { ok: false, motivo: c.motivo };
    rivalId = rival.id;
  } else if (rivalesElegibles(liga, creador.id).length === 0) {
    return { ok: false, motivo: Number.isFinite(reunionesRequeridas(config.formatoLiga)) ? 'Ya jugaste con todos los rivales que permite el formato.' : 'No hay otros jugadores activos.' };
  }

  const fecha = String(d.fecha || '').trim();
  if (!esFechaValida(fecha)) return { ok: false, motivo: 'La fecha no es válida.' };
  if (fecha < hoy) return { ok: false, motivo: 'La fecha ya pasó.' };

  const hora = String(d.hora || '').trim();
  if (hora && !esHoraValida(hora)) return { ok: false, motivo: 'La hora no es válida.' };

  const lugarId = String(d.lugarId || LUGAR_CONVENIR).trim();
  if (lugarId !== LUGAR_CONVENIR && !(config.lugares || []).some((l) => l.id === lugarId)) {
    return { ok: false, motivo: 'Elige un lugar de la lista.' };
  }

  const nota = String(d.nota || '').trim().replace(/\s+/g, ' ');
  if (nota.length > 200) return { ok: false, motivo: 'La nota no puede superar 200 caracteres.' };

  return {
    ok: true,
    motivo: '',
    desafio: {
      tipo,
      creadorId: creador.id,
      rivalId,
      fecha,
      hora,
      horaFlexible: hora ? Boolean(d.horaFlexible) : true,
      lugarId,
      canchaReservada: lugarId !== LUGAR_CONVENIR && Boolean(d.canchaReservada),
      nota,
    },
  };
}

/** Estado a mostrar: un desafío abierto cuya fecha ya pasó se considera vencido (sin escribir nada). */
export function estadoEfectivo(d, hoy = hoyLocal()) {
  if (!d) return 'cancelado';
  if (d.estado === 'abierto' && d.fecha && d.fecha < hoy) return 'vencido';
  return d.estado || 'abierto';
}

/** ¿Puede `jugadorId` aceptar este desafío? */
export function puedeAceptar(d, jugadorId, liga, hoy = hoyLocal()) {
  const estado = estadoEfectivo(d, hoy);
  if (estado === 'vencido') return { ok: false, motivo: 'Este desafío ya venció.' };
  if (estado !== 'abierto') return { ok: false, motivo: 'Este desafío ya no está abierto.' };
  if (!jugadorId) return { ok: false, motivo: 'Elige quién eres.' };
  if (jugadorId === d.creadorId) return { ok: false, motivo: 'No puedes aceptar tu propio desafío.' };
  if (d.tipo === 'directo' && jugadorId !== d.rivalId) return { ok: false, motivo: `Este desafío es para ${nombre(liga, d.rivalId)}.` };
  const j = jugador(liga, jugadorId);
  if (!j) return { ok: false, motivo: 'Jugador desconocido.' };
  if (j.activo === false) return { ok: false, motivo: `${j.nombre} figura como retirado.` };
  const c = canAddMatch(liga, d.creadorId, jugadorId);
  if (!c.ok) return { ok: false, motivo: c.motivo };
  return { ok: true, motivo: '' };
}

/**
 * Quién cancela un desafío según el jugador identificado: 'creador', 'rival' o null si no puede.
 * El creador cancela mientras esté abierto o acordado; el rival, solo si ya está acordado.
 */
export function quienCancela(d, jugadorId) {
  if (!d || !jugadorId) return null;
  if (!['abierto', 'acordado'].includes(d.estado)) return null;
  if (d.creadorId === jugadorId) return 'creador';
  if (d.estado === 'acordado' && d.aceptadoPorId === jugadorId) return 'rival';
  return null;
}

export function puedeCancelar(d, jugadorId) {
  return quienCancela(d, jugadorId) !== null;
}

/** Orden: por fecha y hora, luego por creación. */
export function ordenarDesafios(lista) {
  return [...(lista || [])].sort((a, b) => {
    const ka = `${a.fecha || ''} ${a.hora || '99:99'}`;
    const kb = `${b.fecha || ''} ${b.hora || '99:99'}`;
    if (ka !== kb) return ka < kb ? -1 : 1;
    return String(a.id || '') < String(b.id || '') ? -1 : 1;
  });
}

const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** "2026-12-06" + "18:00" → "sáb 6 dic, 18:00" (o "sáb 6 dic, hora a convenir"). */
export function describirCuando(d) {
  if (!d || !esFechaValida(d.fecha)) return '';
  const [y, m, dia] = d.fecha.split('-').map(Number);
  const dt = new Date(y, m - 1, dia);
  const fecha = `${DIAS[dt.getDay()]} ${dia} ${MESES[m - 1]}`;
  if (!d.hora) return `${fecha}, hora a convenir`;
  return `${fecha}, ${d.hora}${d.horaFlexible ? ' (aprox.)' : ''}`;
}

/** Texto listo para compartir por WhatsApp u otro mensajero. */
export function textoCompartir(d, liga) {
  const config = (liga && liga.config) || {};
  const lugar = nombreLugar(config, d.lugarId) + (d.canchaReservada ? ' (cancha reservada)' : '');
  const nombreLiga = config.nombre || 'Liga de tenis';
  if (d.estado === 'acordado') {
    return `🎾 ${nombreLiga}: partido acordado. ${nombre(liga, d.creadorId)} vs ${nombre(liga, d.aceptadoPorId)} · ${describirCuando(d)} · ${lugar}.${d.nota ? ` ${d.nota}` : ''}`;
  }
  const quien = d.tipo === 'directo' ? `${nombre(liga, d.creadorId)} desafía a ${nombre(liga, d.rivalId)}` : `${nombre(liga, d.creadorId)} busca rival`;
  return `🎾 ${nombreLiga}: ${quien} · ${describirCuando(d)} · ${lugar}.${d.nota ? ` ${d.nota}` : ''} ¿Quién acepta?`;
}

/** Datos para prellenar el formulario de resultado a partir de un desafío acordado. */
export function datosPartidoDesdeDesafio(d, hoy = hoyLocal()) {
  return {
    jugador1: d.creadorId,
    jugador2: d.aceptadoPorId,
    fecha: d.fecha && d.fecha <= hoy ? d.fecha : hoy,
    desafioId: d.id,
  };
}
