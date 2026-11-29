// Identidad del jugador en este navegador.
// Cada jugador crea una clave personal una vez (con el PIN de la liga). Después, cada navegador se
// identifica escribiendo la huella de esa clave en accesosJugador/{uid}; las reglas la comparan con la
// vigente en cada operación, así que nadie puede actuar a nombre de otro sin su clave.

import { leerLocal, guardarLocal } from '../util.js';
import { sesionAnonima } from '../auth.js';
import { getAuthInstance, leerAccesoJugador } from '../db.js';
import { guardarAccesoPin, guardarAccesoClave, borrarAccesoJugador, guardarClaveJugador, marcarConClave } from '../store.js';
import { LigaError, validarClave, hashClave } from '../core/model.js';
import { fotoDe } from './avatar.js';

let cache = null; // { uid, jugadorId, claveHash }
let demo = null; // En la vista de demostración la identidad se simula y no se escribe nada.

function avisarCambio() {
  document.dispatchEvent(new CustomEvent('liga:perfil'));
}

function recordar(jugadorId) {
  if ((leerLocal('soy', '') || '') === (jugadorId || '')) return false;
  guardarLocal('soy', jugadorId || '');
  return true;
}

/** Jugador recordado en este navegador (para pintar sin esperar a la red). Lo confirma identidad(). */
export function quienSoy() {
  if (demo) return demo.jugadorId || '';
  return leerLocal('soy', '') || '';
}

export function tieneClave(liga, jugadorId) {
  const p = liga && liga.perfiles ? liga.perfiles[jugadorId] : null;
  return Boolean(p && p.conClave === true);
}

export function activarDemo(jugadorId = '') {
  demo = { uid: 'anon1', jugadorId };
}

export function esDemo() {
  return Boolean(demo);
}

/** Identidad confirmada de este navegador: { uid, jugadorId, claveHash } o null. No crea sesiones. */
export async function identidad() {
  if (demo) return demo.jugadorId ? { ...demo } : null;
  if (cache) return cache;
  let auth;
  try { auth = getAuthInstance(); } catch { return null; }
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) {
    if (recordar('')) avisarCambio();
    return null;
  }
  const a = await leerAccesoJugador(user.uid);
  if (a === undefined) return null; // Sin conexión: no se sabe; se conserva el recuerdo local.
  if (a && a.jugadorId && a.claveHash) {
    cache = { uid: user.uid, jugadorId: a.jugadorId, claveHash: a.claveHash };
    if (recordar(a.jugadorId)) avisarCambio();
    return cache;
  }
  if (recordar('')) avisarCambio();
  return null;
}

/**
 * Entra como un jugador. Si ya tiene clave basta con ella; si no, se crea con el PIN de la liga.
 * Lanza LigaError con un mensaje para mostrar.
 */
export async function entrar(liga, { jugadorId, clave, pin }) {
  if (!jugadorId) throw new LigaError('Elige quién eres.');
  const v = validarClave(clave);
  if (!v.ok) throw new LigaError(v.motivo);
  if (demo) {
    demo = { ...demo, jugadorId };
    avisarCambio();
    return { ...demo };
  }
  const uid = await sesionAnonima();
  const huella = await hashClave(jugadorId, v.clave);
  const fijar = () => {
    cache = { uid, jugadorId, claveHash: huella };
    recordar(jugadorId);
    avisarCambio();
    return cache;
  };
  // 1) El jugador ya tiene clave y es esta.
  try {
    await guardarAccesoClave(uid, jugadorId, huella);
    return fijar();
  } catch (e) {
    if (!e || e.code !== 'permission-denied') throw e;
  }
  if (tieneClave(liga, jugadorId)) throw new LigaError('Clave incorrecta. Si la olvidaste, pídele al administrador que la reinicie.');
  // 2) Aún no tiene clave: se crea con el PIN de la liga.
  const pinLimpio = String(pin || '').trim();
  if (!pinLimpio) throw new LigaError('Ingresa el PIN de la liga para crear tu clave.');
  try {
    await guardarAccesoPin(uid, pinLimpio);
  } catch (e) {
    if (e && e.code === 'permission-denied') throw new LigaError('PIN de la liga incorrecto. Pídeselo al administrador.');
    throw e;
  }
  try {
    await guardarClaveJugador(jugadorId, huella);
  } catch (e) {
    if (e && e.code === 'permission-denied') throw new LigaError('Este jugador ya tiene una clave y no es esa. Si es tu perfil, pídele al administrador que la reinicie.');
    throw e;
  }
  await guardarAccesoClave(uid, jugadorId, huella);
  try { await marcarConClave(jugadorId, fotoDe(liga, jugadorId)); } catch { /* la marca pública se repone al guardar el perfil */ }
  return fijar();
}

/** Cambia la clave del jugador que entró; los demás dispositivos tendrán que escribir la nueva. */
export async function cambiarClave(nueva) {
  const v = validarClave(nueva);
  if (!v.ok) throw new LigaError(v.motivo);
  if (demo) return;
  const yo = await identidad();
  if (!yo) throw new LigaError('Primero entra con tu clave actual.');
  const huella = await hashClave(yo.jugadorId, v.clave);
  await comoJugador(async () => {
    await guardarClaveJugador(yo.jugadorId, huella);
    await guardarAccesoClave(yo.uid, yo.jugadorId, huella);
  });
  cache = { ...yo, claveHash: huella };
}

/** Olvida al jugador en este navegador. */
export async function salir() {
  if (demo) {
    demo = { ...demo, jugadorId: '' };
    avisarCambio();
    return;
  }
  const yo = cache;
  cache = null;
  recordar('');
  avisarCambio();
  if (yo) { try { await borrarAccesoJugador(yo.uid); } catch { /* sin conexión: el recuerdo local ya se borró */ } }
}

/**
 * Ejecuta una escritura a nombre del jugador que entró: accion({ uid, jugadorId }).
 * Si las reglas la rechazan, la clave ya no es la vigente (se cambió o se reinició).
 */
export async function comoJugador(accion) {
  if (demo) throw new LigaError('En la vista de demostración no se guardan cambios.');
  const yo = await identidad();
  if (!yo) throw new LigaError('Primero entra con tu perfil.');
  try {
    return await accion(yo);
  } catch (e) {
    if (e && e.code === 'permission-denied') {
      // ¿Sigue vigente la clave de este navegador? Reescribir el acceso solo se acepta si lo está.
      let vigente = true;
      try { await guardarAccesoClave(yo.uid, yo.jugadorId, yo.claveHash); } catch (e2) { vigente = !(e2 && e2.code === 'permission-denied'); }
      if (!vigente) {
        cache = null;
        recordar('');
        avisarCambio();
        throw new LigaError('Tu clave cambió o fue reiniciada. Entra de nuevo con tu perfil.');
      }
      throw new LigaError('No se pudo guardar: los datos no pasaron la verificación o ya cambiaron. Actualiza la página e intenta de nuevo.');
    }
    throw e;
  }
}
