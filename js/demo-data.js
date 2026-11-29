// Datos de ejemplo para previsualizar la página sin conexión a Firebase (index.html?demo=1).

import { normalizarConfig } from './core/model.js';
import { generarRoundRobin } from './core/fixtures.js';

const nombres = ['Ana Pérez', 'Beto Díaz', 'Carla Rojas', 'Dino Soto', 'Elena Vidal', 'Fabián Mora', 'Gabriela Núñez'];
const jugadores = nombres.map((n, i) => ({ id: `j_demo${i}`, nombre: n, activo: i !== 6, creadoEn: '2026-03-01T00:00:00Z' }));
const ids = jugadores.map((j) => j.id);
const cal = generarRoundRobin(ids.slice(0, 6), 1);

const marcadores = [
  [[6, 4], [3, 6], [10, 8]], [[6, 2], [6, 3]], [[7, 6], [6, 4]], [[4, 6], [6, 3], [10, 5]], [[6, 0], [6, 1]],
  [[3, 6], [2, 6]], [[6, 4], [6, 4]], [[7, 5], [4, 6], [8, 10]], [[6, 3], [6, 2]], [[2, 6], [6, 4], [10, 7]],
];
const partidos = [];
let k = 0;
for (const jornada of cal.jornadas.slice(0, 4)) {
  for (const [a, b] of jornada) {
    if (k >= marcadores.length) break;
    const sets = marcadores[k];
    const ganaA = sets.filter((s) => s[0] > s[1]).length > sets.filter((s) => s[0] < s[1]).length;
    const dia = 3 + k * 2;
    partidos.push({
      id: `p_demo${k}`, fase: 'liga', llaveId: null, jugador1: a, jugador2: b,
      fecha: `2026-03-${String(dia).padStart(2, '0')}`, formatoPartido: 'bo3_super', sets,
      ganador: ganaA ? a : b, estado: 'completo', nota: k === 2 ? 'Cancha 3' : '', origen: 'admin',
      ingresadoPor: 'Nicolás', ingresadoEn: `2026-03-${String(dia).padStart(2, '0')}T20:00:00Z`,
    });
    k += 1;
  }
}
partidos.push({
  id: 'p_demo_wo', fase: 'liga', llaveId: null, jugador1: ids[6], jugador2: ids[0], fecha: '2026-03-25', formatoPartido: 'bo3_super',
  sets: [], ganador: ids[0], estado: 'wo', nota: '', origen: 'admin', ingresadoPor: 'Nicolás', ingresadoEn: '2026-03-25T20:00:00Z',
});

export const ligaDemo = {
  config: normalizarConfig({
    configurada: true,
    nombre: 'Liga Polvo de Ladrillo',
    temporada: '2026',
    lema: 'Donde cada punto se gana con las zapatillas naranjas.',
    formatoLiga: 'rr1_playoffs',
    formatoPartido: 'bo3_super',
    modoPartidos: 'jornadas',
    lugares: [
      { nombre: 'Club Arcilla', detalle: 'Canchas 1 a 3, Av. del Parque 1200' },
      { nombre: 'Parque Municipal', detalle: 'Cancha pública, hay que llegar temprano' },
    ],
    calendario: { generadoEn: '2026-03-01T00:00:00Z', jugadores: cal.jugadores, jornadas: cal.jornadas, libres: cal.libres },
    updatedAt: new Date(Date.now() - 7 * 60000).toISOString(),
    updatedBy: 'Nicolás',
  }),
  jugadores,
  partidos,
  playoffs: null,
  perfiles: {
    [ids[4]]: { foto: fotoDemo('#C8562B', '#E0DF55') },
    [ids[0]]: { foto: fotoDemo('#0E4D3A', '#9ED4B7') },
  },
};

// Foto de ejemplo: un retrato esquemático en SVG (en la liga real son fotos JPEG reducidas).
function fotoDemo(fondo, piel) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" fill="${fondo}"/><circle cx="48" cy="38" r="18" fill="${piel}"/><path d="M14 96c4-22 18-32 34-32s30 10 34 32z" fill="${piel}"/></svg>`;
  return `data:image/svg+xml;base64,${btoa(svg)}`;
}

export const inscripcionesDemo = [
  { id: 'insc1', nombre: 'Hernán Lagos', contacto: '+56 9 8765 4321', mensaje: 'Puedo jugar sábados por la mañana', estado: 'pendiente', enviadoPorUid: 'anon3', creadoEn: new Date(Date.now() - 1800000) },
  { id: 'insc2', nombre: 'Ana Perez', contacto: '', mensaje: '', estado: 'pendiente', enviadoPorUid: 'anon4', creadoEn: new Date(Date.now() - 5400000) },
];

export const propuestasDemo = [
  { id: 'prop1', fase: 'liga', llaveId: null, jugador1: ids[3], jugador2: ids[1], fecha: '2026-03-27', formatoPartido: 'bo3_super', sets: [[6, 3], [4, 6], [10, 6]], ganador: ids[3], estado: 'completo', nota: '', estadoPropuesta: 'pendiente', enviadoPorUid: 'anon1', enviadoComo: ids[3], creadoEn: new Date(Date.now() - 3600000) },
  { id: 'prop2', fase: 'liga', llaveId: null, jugador1: ids[0], jugador2: ids[5], fecha: '2026-03-28', formatoPartido: 'bo3_super', sets: [[6, 2], [6, 1]], ganador: ids[0], estado: 'completo', nota: '', estadoPropuesta: 'pendiente', enviadoPorUid: 'anon2', enviadoComo: ids[0], creadoEn: new Date(Date.now() - 7200000) },
];
function enDias(n) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export const desafiosDemo = [
  { id: 'des1', tipo: 'abierto', creadorId: ids[4], creadoPorUid: 'anon5', rivalId: null, fecha: enDias(2), hora: '18:30', horaFlexible: true, lugarId: 'l_club-arcilla', canchaReservada: true, nota: 'Llevo pelotas nuevas', estado: 'abierto', creadoEn: new Date(Date.now() - 3600000) },
  { id: 'des2', tipo: 'directo', creadorId: ids[1], creadoPorUid: 'anon2', rivalId: ids[3], fecha: enDias(4), hora: '10:00', horaFlexible: false, lugarId: 'l_parque-municipal', nota: '', estado: 'abierto', creadoEn: new Date(Date.now() - 7200000) },
  { id: 'des3', tipo: 'abierto', creadorId: ids[2], creadoPorUid: 'anon3', rivalId: null, fecha: enDias(6), hora: '', horaFlexible: true, lugarId: 'convenir', nota: 'Cualquier tarde de esa semana', estado: 'abierto', creadoEn: new Date(Date.now() - 86400000) },
  { id: 'des4', tipo: 'abierto', creadorId: ids[0], creadoPorUid: 'anon1', rivalId: null, fecha: enDias(1), hora: '20:00', horaFlexible: false, lugarId: 'l_club-arcilla', canchaReservada: true, nota: '', estado: 'acordado', aceptadoPorId: ids[1], aceptadoPorUid: 'anon2', aceptadoEn: new Date(Date.now() - 1800000), creadoEn: new Date(Date.now() - 172800000) },
  { id: 'des5', tipo: 'directo', creadorId: ids[4], creadoPorUid: 'anon5', rivalId: ids[5], fecha: enDias(-1), hora: '19:00', horaFlexible: false, lugarId: 'l_parque-municipal', nota: '', estado: 'acordado', aceptadoPorId: ids[5], aceptadoPorUid: 'anon6', aceptadoEn: new Date(Date.now() - 259200000), creadoEn: new Date(Date.now() - 345600000) },
  { id: 'des6', tipo: 'abierto', creadorId: ids[5], creadoPorUid: 'anon6', rivalId: null, fecha: enDias(-3), hora: '', horaFlexible: true, lugarId: 'convenir', nota: '', estado: 'abierto', creadoEn: new Date(Date.now() - 600000000) },
  { id: 'des7', tipo: 'abierto', creadorId: ids[1], creadoPorUid: 'anon2', rivalId: null, fecha: '2026-03-05', hora: '18:00', horaFlexible: false, lugarId: 'l_club-arcilla', nota: '', estado: 'jugado', aceptadoPorId: ids[2], aceptadoPorUid: 'anon3', partidoId: 'p_demo1', creadoEn: new Date('2026-03-01T10:00:00Z') },
  { id: 'des8', tipo: 'abierto', creadorId: ids[4], creadoPorUid: 'anon5', rivalId: null, fecha: '2026-03-10', hora: '', horaFlexible: true, lugarId: 'convenir', nota: '', estado: 'cancelado', canceladoPor: 'creador', motivoCancel: 'Me lesioné', creadoEn: new Date('2026-03-08T10:00:00Z') },
];

export const historialDemo = [
  { id: 'h1', accion: 'partido', detalle: 'Resultado ingresado: Ana Pérez vs Fabián Mora · 6-4 3-6 [10-8] · 2026-03-03', actor: 'Nicolás', fecha: '2026-03-03T20:00:00Z' },
  { id: 'h2', accion: 'calendario', detalle: 'Calendario generado: 5 jornadas, 6 jugadores', actor: 'Nicolás', fecha: '2026-03-01T10:00:00Z' },
];
