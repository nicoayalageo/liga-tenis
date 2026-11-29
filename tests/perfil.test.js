import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validarPerfil, esEmailValido, MAX_FOTO_CARACTERES, validarClave, hashClave } from '../js/core/model.js';
import { coronas } from '../js/core/standings.js';
import { validarDesafio } from '../js/core/desafios.js';
import { normalizarConfig } from '../js/core/model.js';

test('validarPerfil acepta correo y foto válidos', () => {
  const foto = `data:image/jpeg;base64,${'A'.repeat(100)}=`;
  const v = validarPerfil({ email: ' ana@ejemplo.cl ', foto });
  assert.equal(v.ok, true);
  assert.deepEqual(v.perfil, { email: 'ana@ejemplo.cl', foto });
  assert.deepEqual(validarPerfil({}).perfil, { email: '', foto: null });
  assert.deepEqual(validarPerfil({ email: '', foto: '' }).perfil, { email: '', foto: null });
});

test('validarPerfil rechaza correo o foto inválidos', () => {
  assert.match(validarPerfil({ email: 'no-es-correo' }).motivo, /correo/);
  assert.match(validarPerfil({ foto: 'data:image/gif;base64,AAAA' }).motivo, /JPEG/);
  assert.match(validarPerfil({ foto: 'data:text/html;base64,AAAA' }).motivo, /JPEG/);
  assert.match(validarPerfil({ foto: `data:image/png;base64,${'A'.repeat(MAX_FOTO_CARACTERES)}` }).motivo, /grande/);
  assert.equal(esEmailValido('a@b.co'), true);
  assert.equal(esEmailValido('a b@c.d'), false);
});

const p = (id, j1, j2) => ({ id, fase: 'liga', jugador1: j1, jugador2: j2, sets: [[6, 0], [6, 0]], ganador: j1, estado: 'completo', formatoPartido: 'bo3', fecha: '2026-01-01' });

test('coronas: oro, plata y bronce para los tres primeros con partidos; cambian con la tabla', () => {
  const liga = {
    config: normalizarConfig({ formatoLiga: 'libre' }),
    jugadores: ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, nombre: id.toUpperCase(), activo: true })),
    partidos: [p('1', 'a', 'b'), p('2', 'a', 'c'), p('3', 'b', 'c'), p('4', 'c', 'd')],
  };
  // a: 2 pts, b: 1, c: 1, d: 0, e: sin partidos.
  const c1 = coronas(liga);
  assert.equal(c1.get('a'), 'oro');
  assert.ok(['plata'].includes(c1.get('b')) || ['plata'].includes(c1.get('c')));
  assert.equal(c1.has('e'), false, 'sin partidos no hay corona');
  assert.equal([...c1.values()].filter((x) => x === 'oro').length, 1);
  // d gana tres partidos y pasa al primer lugar: la corona se mueve sola.
  liga.partidos.push(p('5', 'd', 'a'), p('6', 'd', 'b'), p('7', 'd', 'e'));
  const c2 = coronas(liga);
  assert.equal(c2.get('d'), 'oro');
  assert.equal(c2.get('a'), 'plata');
  // Retirado: no lleva corona aunque tenga puntos.
  liga.jugadores[3].activo = false;
  assert.equal(coronas(liga).has('d'), false);
  assert.equal(coronas(liga).get('a'), 'oro');
});

test('coronas: empate en puntos sin desempate comparte corona', () => {
  const liga = {
    config: normalizarConfig({ formatoLiga: 'libre', desempate: [] }),
    jugadores: ['a', 'b', 'c'].map((id) => ({ id, nombre: id, activo: true })),
    partidos: [p('1', 'a', 'c'), p('2', 'b', 'c')],
  };
  const c = coronas(liga);
  assert.equal(c.get('a'), 'oro');
  assert.equal(c.get('b'), 'oro');
  assert.equal(c.get('c'), 'bronce');
});

test('validarDesafio: cancha reservada solo con lugar concreto', () => {
  const liga = {
    config: normalizarConfig({ formatoLiga: 'libre', lugares: [{ nombre: 'Club' }] }),
    jugadores: [{ id: 'a', nombre: 'A', activo: true }, { id: 'b', nombre: 'B', activo: true }],
    partidos: [],
  };
  const base = { tipo: 'abierto', creadorId: 'a', fecha: '2099-01-01', canchaReservada: true };
  assert.equal(validarDesafio({ ...base, lugarId: 'l_club' }, liga).desafio.canchaReservada, true);
  assert.equal(validarDesafio({ ...base, lugarId: 'convenir' }, liga).desafio.canchaReservada, false);
  assert.equal(validarDesafio({ ...base, lugarId: 'l_club', canchaReservada: false }, liga).desafio.canchaReservada, false);
});

test('validarClave: entre 4 y 40 caracteres, sin espacios en los extremos', () => {
  assert.equal(validarClave('abc').ok, false);
  assert.equal(validarClave('   abc   ').ok, false);
  assert.deepEqual(validarClave(' saque1 '), { ok: true, motivo: '', clave: 'saque1' });
  assert.equal(validarClave('x'.repeat(41)).ok, false);
  assert.equal(validarClave(null).ok, false);
});

test('hashClave: hexadecimal de 64, estable, distinto por jugador y por clave', async () => {
  const a = await hashClave('j_ana', 'saque1');
  assert.match(a, /^[a-f0-9]{64}$/);
  assert.equal(a, await hashClave('j_ana', ' saque1 '));
  assert.notEqual(a, await hashClave('j_beto', 'saque1'));
  assert.notEqual(a, await hashClave('j_ana', 'Saque1'));
});
