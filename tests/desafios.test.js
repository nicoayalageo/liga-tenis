import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  validarDesafio, estadoEfectivo, puedeAceptar, puedeCancelar, quienCancela, ordenarDesafios, describirCuando, textoCompartir,
  datosPartidoDesdeDesafio, rivalesElegibles, esHoraValida,
} from '../js/core/desafios.js';
import { normalizarConfig } from '../js/core/model.js';

const HOY = '2026-12-01';

function liga(formatoLiga = 'rr1', extra = {}) {
  return {
    config: normalizarConfig({
      nombre: 'Liga Test',
      formatoLiga,
      modoPartidos: 'acuerdo',
      lugares: [{ nombre: 'Club Arcilla', detalle: 'Cancha 2' }, { nombre: 'Parque' }],
    }),
    jugadores: [
      { id: 'a', nombre: 'Ana', activo: true }, { id: 'b', nombre: 'Beto', activo: true },
      { id: 'c', nombre: 'Carla', activo: true }, { id: 'd', nombre: 'Dino', activo: false },
    ],
    partidos: [],
    playoffs: null,
    ...extra,
  };
}
const partido = (id, j1, j2) => ({ id, fase: 'liga', jugador1: j1, jugador2: j2, sets: [[6, 0], [6, 0]], ganador: j1, estado: 'completo', formatoPartido: 'bo3', fecha: '2026-01-01' });
const base = { tipo: 'abierto', creadorId: 'a', fecha: '2026-12-06', hora: '18:00', horaFlexible: false, lugarId: 'l_club-arcilla', nota: '  Llevo  pelotas ' };

test('validarDesafio normaliza un desafío abierto', () => {
  const v = validarDesafio(base, liga(), HOY);
  assert.equal(v.ok, true, v.motivo);
  assert.deepEqual(v.desafio, { tipo: 'abierto', creadorId: 'a', rivalId: null, fecha: '2026-12-06', hora: '18:00', horaFlexible: false, lugarId: 'l_club-arcilla', canchaReservada: false, nota: 'Llevo pelotas' });
});

test('validarDesafio: sin hora queda flexible y "a convenir" es un lugar válido', () => {
  const v = validarDesafio({ ...base, hora: '', lugarId: 'convenir' }, liga(), HOY);
  assert.equal(v.ok, true);
  assert.equal(v.desafio.horaFlexible, true);
  assert.equal(v.desafio.lugarId, 'convenir');
  assert.equal(validarDesafio({ ...base, lugarId: '' }, liga(), HOY).desafio.lugarId, 'convenir');
});

test('validarDesafio rechaza datos inválidos', () => {
  const L = liga();
  assert.match(validarDesafio({ ...base, creadorId: '' }, L, HOY).motivo, /quién eres/);
  assert.match(validarDesafio({ ...base, creadorId: 'd' }, L, HOY).motivo, /retirado/);
  assert.match(validarDesafio({ ...base, fecha: '2026-11-30' }, L, HOY).motivo, /ya pasó/);
  assert.match(validarDesafio({ ...base, fecha: '06/12/2026' }, L, HOY).motivo, /fecha/);
  assert.match(validarDesafio({ ...base, hora: '25:00' }, L, HOY).motivo, /hora/);
  assert.match(validarDesafio({ ...base, lugarId: 'l_otro' }, L, HOY).motivo, /lugar/);
  assert.match(validarDesafio({ ...base, nota: 'x'.repeat(201) }, L, HOY).motivo, /200/);
  assert.equal(validarDesafio({ ...base, fecha: HOY }, L, HOY).ok, true, 'hoy es válido');
});

test('validarDesafio directo exige rival válido y respeta el formato', () => {
  const L = liga('rr1');
  assert.match(validarDesafio({ ...base, tipo: 'directo' }, L, HOY).motivo, /a quién desafías/);
  assert.match(validarDesafio({ ...base, tipo: 'directo', rivalId: 'a' }, L, HOY).motivo, /ti mismo/);
  assert.match(validarDesafio({ ...base, tipo: 'directo', rivalId: 'd' }, L, HOY).motivo, /inactivo/);
  const ok = validarDesafio({ ...base, tipo: 'directo', rivalId: 'b' }, L, HOY);
  assert.equal(ok.ok, true);
  assert.equal(ok.desafio.rivalId, 'b');
  L.partidos.push(partido('p1', 'a', 'b'));
  assert.match(validarDesafio({ ...base, tipo: 'directo', rivalId: 'b' }, L, HOY).motivo, /ya jugaron/);
  // En liga libre no hay tope.
  const libre = liga('libre');
  libre.partidos.push(partido('p1', 'a', 'b'));
  assert.equal(validarDesafio({ ...base, tipo: 'directo', rivalId: 'b' }, libre, HOY).ok, true);
});

test('validarDesafio abierto exige que quede algún rival por jugar', () => {
  const L = liga('rr1');
  L.partidos.push(partido('p1', 'a', 'b'), partido('p2', 'a', 'c'));
  assert.deepEqual(rivalesElegibles(L, 'a'), []);
  assert.match(validarDesafio(base, L, HOY).motivo, /Ya jugaste con todos/);
  assert.deepEqual(rivalesElegibles(L, 'b'), ['c']);
});

test('estadoEfectivo marca vencidos solo si siguen abiertos', () => {
  assert.equal(estadoEfectivo({ estado: 'abierto', fecha: '2026-11-30' }, HOY), 'vencido');
  assert.equal(estadoEfectivo({ estado: 'abierto', fecha: HOY }, HOY), 'abierto');
  assert.equal(estadoEfectivo({ estado: 'acordado', fecha: '2026-11-01' }, HOY), 'acordado');
  assert.equal(estadoEfectivo({ estado: 'jugado', fecha: '2026-11-01' }, HOY), 'jugado');
});

test('puedeAceptar: reglas de aceptación', () => {
  const L = liga('rr1');
  const abierto = { id: 'd1', tipo: 'abierto', creadorId: 'a', estado: 'abierto', fecha: '2026-12-06' };
  assert.equal(puedeAceptar(abierto, 'b', L, HOY).ok, true);
  assert.match(puedeAceptar(abierto, 'a', L, HOY).motivo, /propio/);
  assert.match(puedeAceptar(abierto, '', L, HOY).motivo, /quién eres/);
  assert.match(puedeAceptar(abierto, 'd', L, HOY).motivo, /retirado|inactivo/);
  assert.match(puedeAceptar(abierto, 'zz', L, HOY).motivo, /desconocido/i);
  assert.match(puedeAceptar({ ...abierto, fecha: '2026-11-01' }, 'b', L, HOY).motivo, /venció/);
  assert.match(puedeAceptar({ ...abierto, estado: 'acordado' }, 'b', L, HOY).motivo, /no está abierto/);
  const directo = { ...abierto, tipo: 'directo', rivalId: 'c' };
  assert.match(puedeAceptar(directo, 'b', L, HOY).motivo, /para Carla/);
  assert.equal(puedeAceptar(directo, 'c', L, HOY).ok, true);
  L.partidos.push(partido('p1', 'c', 'a'));
  assert.match(puedeAceptar(directo, 'c', L, HOY).motivo, /ya jugaron/);
});

test('puedeCancelar y quienCancela: creador siempre, rival solo si está acordado', () => {
  const d = { estado: 'abierto', creadorId: 'a', rivalId: 'b' };
  assert.equal(puedeCancelar(d, 'a'), true);
  assert.equal(puedeCancelar(d, 'b'), false);
  assert.equal(quienCancela(d, 'a'), 'creador');
  const ac = { estado: 'acordado', creadorId: 'a', aceptadoPorId: 'b' };
  assert.equal(quienCancela(ac, 'b'), 'rival');
  assert.equal(puedeCancelar(ac, 'c'), false);
  assert.equal(puedeCancelar({ ...ac, estado: 'jugado' }, 'a'), false);
  assert.equal(puedeCancelar(null, 'a'), false);
  assert.equal(quienCancela(ac, ''), null);
});

test('ordenarDesafios por fecha, hora y luego id', () => {
  const lista = [
    { id: 'x', fecha: '2026-12-07', hora: '' },
    { id: 'y', fecha: '2026-12-06', hora: '20:00' },
    { id: 'z', fecha: '2026-12-06', hora: '09:00' },
    { id: 'w', fecha: '2026-12-06', hora: '' },
  ];
  assert.deepEqual(ordenarDesafios(lista).map((d) => d.id), ['z', 'y', 'w', 'x']);
});

test('describirCuando y texto para compartir', () => {
  assert.equal(describirCuando({ fecha: '2026-12-06', hora: '18:00' }), 'dom 6 dic, 18:00');
  assert.equal(describirCuando({ fecha: '2026-12-06', hora: '18:00', horaFlexible: true }), 'dom 6 dic, 18:00 (aprox.)');
  assert.equal(describirCuando({ fecha: '2026-12-06', hora: '' }), 'dom 6 dic, hora a convenir');
  assert.equal(describirCuando({ fecha: 'no' }), '');
  const L = liga();
  const abierto = { tipo: 'abierto', creadorId: 'a', estado: 'abierto', fecha: '2026-12-06', hora: '18:00', lugarId: 'l_club-arcilla', nota: '' };
  assert.equal(textoCompartir(abierto, L), '🎾 Liga Test: Ana busca rival · dom 6 dic, 18:00 · Club Arcilla. ¿Quién acepta?');
  const directo = { ...abierto, tipo: 'directo', rivalId: 'b', lugarId: 'convenir', nota: 'Llevo pelotas' };
  assert.equal(textoCompartir(directo, L), '🎾 Liga Test: Ana desafía a Beto · dom 6 dic, 18:00 · A convenir. Llevo pelotas ¿Quién acepta?');
  const acordado = { ...abierto, estado: 'acordado', aceptadoPorId: 'c' };
  assert.equal(textoCompartir(acordado, L), '🎾 Liga Test: partido acordado. Ana vs Carla · dom 6 dic, 18:00 · Club Arcilla.');
});

test('datosPartidoDesdeDesafio no propone fechas futuras', () => {
  const d = { id: 'd1', creadorId: 'a', aceptadoPorId: 'b', fecha: '2026-12-06' };
  assert.deepEqual(datosPartidoDesdeDesafio(d, HOY), { jugador1: 'a', jugador2: 'b', fecha: HOY, desafioId: 'd1' });
  assert.equal(datosPartidoDesdeDesafio({ ...d, fecha: '2026-11-20' }, HOY).fecha, '2026-11-20');
});

test('esHoraValida', () => {
  assert.equal(esHoraValida('00:00'), true);
  assert.equal(esHoraValida('23:59'), true);
  assert.equal(esHoraValida('24:00'), false);
  assert.equal(esHoraValida('9:00'), false);
  assert.equal(esHoraValida(''), false);
});
