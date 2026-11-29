// Identidad y PIN del jugador en este navegador.
// El PIN se valida una vez (accesosJugador/{uid}) y las reglas lo verifican en cada escritura posterior.

import { h, $, leerLocal, guardarLocal } from '../util.js';
import { sesionAnonima } from '../auth.js';
import { getAuthInstance, leerAccesoJugador } from '../db.js';
import { guardarAccesoJugador } from '../store.js';
import { LigaError } from '../core/model.js';

let cache = null; // { uid, pin, jugadorId }

export function quienSoy() {
  return leerLocal('soy', '') || '';
}

export function recordarQuienSoy(jugadorId) {
  if (jugadorId) guardarLocal('soy', jugadorId);
}

/** Acceso ya validado por este navegador, o null. No crea sesiones nuevas. */
export async function accesoGuardado() {
  if (cache) return cache;
  let user = null;
  try { user = getAuthInstance().currentUser; } catch { return null; }
  if (!user) return null;
  const a = await leerAccesoJugador(user.uid);
  if (a && a.pin) cache = { uid: user.uid, pin: a.pin, jugadorId: a.jugadorId || quienSoy() };
  return cache;
}

/** Valida el PIN contra las reglas y lo guarda para este navegador. Lanza LigaError si es incorrecto. */
export async function validarYGuardarPin(pin, jugadorId) {
  const uid = await sesionAnonima();
  try {
    await guardarAccesoJugador(uid, pin, jugadorId);
  } catch (e) {
    if (e && e.code === 'permission-denied') throw new LigaError('PIN incorrecto. Pídeselo al administrador.');
    throw e;
  }
  cache = { uid, pin: String(pin).trim(), jugadorId };
  recordarQuienSoy(jugadorId);
  return cache;
}

export function olvidarAcceso() {
  cache = null;
}

/** Actualiza en memoria el jugador asociado al acceso (tras reescribir accesosJugador). */
export function fijarJugadorAcceso(jugadorId) {
  if (cache) cache = { ...cache, jugadorId };
  recordarQuienSoy(jugadorId);
}

/**
 * Ejecuta una escritura de jugador: valida el PIN si se ingresó uno, usa el guardado si no,
 * y traduce un rechazo de las reglas a un mensaje claro.
 */
export async function conAccesoJugador({ pin, jugadorId }, accion) {
  let acceso = await accesoGuardado();
  if (pin) acceso = await validarYGuardarPin(pin, jugadorId);
  if (!acceso) throw new LigaError('Ingresa el PIN de la liga.');
  if (jugadorId) recordarQuienSoy(jugadorId);
  try {
    return await accion(acceso.uid, acceso);
  } catch (e) {
    if (e && e.code === 'permission-denied') {
      olvidarAcceso();
      throw new LigaError('No se pudo guardar: el PIN cambió o los datos no pasaron la verificación. Ingresa el PIN de nuevo.');
    }
    throw e;
  }
}

/** Campo de PIN que se oculta cuando ya hay un PIN guardado. */
export function campoPinHtml(id, guardado) {
  return h`
    <div class="campo" data-campo-pin ${guardado ? 'hidden' : ''}>
      <label for="${id}">PIN de la liga</label>
      <input id="${id}" type="password" inputmode="numeric" autocomplete="off" maxlength="20" placeholder="Te lo entrega el administrador">
    </div>
    ${guardado ? h`<p class="texto-suave" style="font-size:0.85rem;margin-bottom:12px" data-pin-guardado>PIN guardado en este navegador. <button type="button" class="btn btn--fantasma btn--sm" data-cambiar-pin>Usar otro PIN</button></p>` : ''}
  `;
}

/** Conecta el botón "Usar otro PIN" y devuelve una función que lee el PIN ingresado (o '' si se usa el guardado). */
export function montarCampoPin(raiz, idInput) {
  const campo = $('[data-campo-pin]', raiz);
  const btn = $('[data-cambiar-pin]', raiz);
  if (btn) btn.addEventListener('click', () => {
    campo.hidden = false;
    $('[data-pin-guardado]', raiz).hidden = true;
    $(`#${idInput}`, raiz).focus();
  });
  return () => (campo.hidden ? '' : $(`#${idInput}`, raiz).value.trim());
}
