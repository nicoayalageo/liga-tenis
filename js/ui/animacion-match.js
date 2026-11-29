// Animación de "¡Match!": dos raquetas chocan la pelota cuando un desafío queda acordado.

import { h, raw, nombreJugador } from '../util.js';
import { avatarHtml } from './avatar.js';

const RAQUETA = '<svg class="raqueta" viewBox="0 0 64 120" aria-hidden="true" focusable="false">'
  + '<ellipse cx="32" cy="34" rx="24" ry="31" fill="none" stroke="currentColor" stroke-width="5"/>'
  + '<path d="M14 20h36M14 34h36M14 48h36M22 8v52M32 4v60M42 8v52" stroke="currentColor" stroke-width="1.4" opacity="0.45"/>'
  + '<path d="M27 64h10l3 10h-16z" fill="currentColor"/><rect x="27" y="74" width="10" height="42" rx="4" fill="currentColor"/></svg>';

/**
 * mostrarMatch({ liga, jugador1, jugador2, duracion })
 * Devuelve una promesa que se resuelve al cerrarse (clic o tiempo).
 */
export function mostrarMatch({ liga, jugador1, jugador2, duracion = 3000 }) {
  return new Promise((resolve) => {
    const el = document.createElement('div');
    el.className = 'match-overlay';
    el.setAttribute('role', 'status');
    el.innerHTML = String(h`
      <div class="match-escena">
        <div class="match-lado match-lado--izq">
          ${avatarHtml(liga, jugador1, { clase: 'avatar--grande', sinCorona: true })}
          <span class="match-raqueta match-raqueta--izq">${raw(RAQUETA)}</span>
          <strong>${nombreJugador(liga, jugador1)}</strong>
        </div>
        <span class="match-pelota" aria-hidden="true"></span>
        <div class="match-lado match-lado--der">
          ${avatarHtml(liga, jugador2, { clase: 'avatar--grande avatar--verde', sinCorona: true })}
          <span class="match-raqueta match-raqueta--der">${raw(RAQUETA)}</span>
          <strong>${nombreJugador(liga, jugador2)}</strong>
        </div>
        <div class="match-texto"><span>¡MATCH!</span><small>Partido acordado</small></div>
        <div class="match-confeti" aria-hidden="true">${raw(Array.from({ length: 14 }, (_, i) => `<i style="--i:${i}"></i>`).join(''))}</div>
      </div>
    `);
    let cerrado = false;
    const cerrar = () => {
      if (cerrado) return;
      cerrado = true;
      el.classList.add('match-overlay--salir');
      setTimeout(() => { el.remove(); resolve(); }, 250);
    };
    el.addEventListener('click', cerrar);
    document.body.appendChild(el);
    const reducido = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setTimeout(cerrar, reducido ? 1500 : duracion);
  });
}
