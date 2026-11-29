// Tarjetas de jugadores.

import { h, fmtPct, nombreJugador } from '../util.js';
import { computeStandings } from '../core/standings.js';
import { pendientes, rivalesPendientes } from '../core/fixtures.js';
import { avatarHtml } from './avatar.js';

export function renderJugadores(contenedor, liga) {
  const filas = computeStandings(liga);
  if (filas.length === 0) { contenedor.innerHTML = ''; return; }
  const sinJornadas = liga.config.modoPartidos === 'acuerdo' || !liga.config.calendario;
  const pend = sinJornadas ? [] : pendientes(liga);
  const proximo = (id) => {
    if (sinJornadas) {
      const n = rivalesPendientes(liga, id).length;
      return n ? `Le faltan ${n} ${n === 1 ? 'rival' : 'rivales'}` : null;
    }
    const p = pend.find((x) => x.jugador1 === id || x.jugador2 === id);
    return p ? `Próximo: ${nombreJugador(liga, p.jugador1 === id ? p.jugador2 : p.jugador1)}` : null;
  };
  contenedor.innerHTML = String(h`
    <div class="jugadores">
      ${filas.map((f, i) => h`
        <article class="tarjeta jugador-card ${f.activo ? '' : 'retirado'}">
          <div class="jugador-card__cab">
            ${avatarHtml(liga, f.jugador, { clase: `avatar--grande ${i % 2 ? 'avatar--verde' : ''}`, nombre: f.nombre })}
            <div class="nombre-celda"><strong>${f.nombre}</strong><small>${f.activo ? h`${f.pg}–${f.pp} en partidos` : 'Retirado'}</small></div>
            <span class="jugador-card__pos" title="Posición">${f.pos}º</span>
          </div>
          <div class="jugador-card__stats">
            <div><b>${f.puntos}</b><small>Puntos</small></div>
            <div><b>${f.pj ? fmtPct(f.pctSets) : '–'}</b><small>Sets</small></div>
            <div><b>${f.pj ? fmtPct(f.pctGames) : '–'}</b><small>Games</small></div>
          </div>
          <div class="jugador-card__pie">
            <span class="forma">${f.forma.length ? f.forma.map((x) => h`<span class="${x === 'G' ? 'g' : 'p'}">${x}</span>`) : h`<span class="texto-suave">Sin partidos</span>`}</span>
            ${f.activo && proximo(f.jugador) ? h`<span>${proximo(f.jugador)}</span>` : ''}
          </div>
        </article>`)}
    </div>
  `);
}
