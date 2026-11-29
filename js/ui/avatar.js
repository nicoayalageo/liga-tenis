// Avatar de jugador: foto de perfil (si la subió) o iniciales, con la corona de los tres primeros de la tabla.

import { h, raw, iniciales, nombreJugador } from '../util.js';
import { coronas } from '../core/standings.js';

// Las coronas se calculan una vez por estado de la liga (cada emisión en tiempo real crea un objeto nuevo).
const cacheCoronas = new WeakMap();

export function coronasDe(liga) {
  if (!cacheCoronas.has(liga)) cacheCoronas.set(liga, coronas(liga));
  return cacheCoronas.get(liga);
}

const ETIQUETA = { oro: '1º de la tabla', plata: '2º de la tabla', bronce: '3º de la tabla' };
const SVG_CORONA = '<svg viewBox="0 0 24 17" aria-hidden="true" focusable="false"><path d="M2.5 12.5 L1 3.5 L7.2 8 L12 1 L16.8 8 L23 3.5 L21.5 12.5 Z"/><rect x="2.5" y="13" width="19" height="3" rx="1.2"/></svg>';

export function fotoDe(liga, jugadorId) {
  const p = liga && liga.perfiles ? liga.perfiles[jugadorId] : null;
  return p && typeof p.foto === 'string' && p.foto.startsWith('data:image/') ? p.foto : null;
}

/**
 * avatarHtml(liga, jugadorId, { clase, nombre, sinCorona })
 * clase: clases extra (avatar--verde, avatar--grande). nombre: para las iniciales si el jugador no está en la liga.
 */
export function avatarHtml(liga, jugadorId, opciones = {}) {
  const nombre = opciones.nombre || nombreJugador(liga, jugadorId);
  const foto = fotoDe(liga, jugadorId);
  const corona = opciones.sinCorona ? null : coronasDe(liga).get(jugadorId);
  const clases = ['avatar', opciones.clase || '', foto ? 'avatar--foto' : '', corona ? `avatar--${corona}` : ''].filter(Boolean).join(' ');
  return h`<span class="${clases}" ${corona ? raw(`title="${ETIQUETA[corona]}"`) : ''}>${foto ? h`<img src="${foto}" alt="">` : iniciales(nombre)}${corona ? raw(`<span class="corona corona--${corona}" aria-label="${ETIQUETA[corona]}">${SVG_CORONA}</span>`) : ''}</span>`;
}
