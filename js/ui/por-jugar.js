// Sección pública "Partidos por jugar": desafíos abiertos, partidos acordados y rivales pendientes.

import { h, raw, $, $$, nombreJugador, escapeHtml } from '../util.js';
import { abrirDialogo, pedirTexto, toast } from './components.js';
import { avatarHtml } from './avatar.js';
import { mostrarMatch } from './animacion-match.js';
import { abrirMiPerfil } from './mi-perfil.js';
import { mensajeError } from '../db.js';
import { aceptarDesafio, cancelarDesafio } from '../store.js';
import { nombreLugar, hoyLocal } from '../core/model.js';
import { estadoEfectivo, puedeAceptar, puedeCancelar, ordenarDesafios, describirCuando, textoCompartir } from '../core/desafios.js';
import { rivalesPendientes, esFormatoConCalendario } from '../core/fixtures.js';
import { quienSoy, accesoGuardado, conAccesoJugador, campoPinHtml, montarCampoPin } from './acceso-jugador.js';
import { abrirEnvioResultado } from './enviar-resultado.js';
import { abrirProponerPartido } from './proponer-partido.js';

function enlaceWhatsApp(texto) {
  return `https://wa.me/?text=${encodeURIComponent(texto)}`;
}

const ICONO_RAQUETA = '<svg class="icono-raqueta" viewBox="0 0 24 24" aria-hidden="true"><path d="M15.5 2a6.5 6.5 0 0 0-5.9 9.2l-7 7a1.6 1.6 0 1 0 2.3 2.3l7-7A6.5 6.5 0 1 0 15.5 2zm0 2.2a4.3 4.3 0 1 1 0 8.6 4.3 4.3 0 0 1 0-8.6z"/></svg>';

function lugarHtml(liga, d) {
  const l = (liga.config.lugares || []).find((x) => x.id === d.lugarId);
  return h`<span class="desafio__lugar" title="${l && l.detalle ? l.detalle : ''}">📍 ${nombreLugar(liga.config, d.lugarId)}${l && l.detalle ? h` <small>· ${l.detalle}</small>` : ''}${d.canchaReservada ? h` <span class="chip chip--exito" title="Quien propuso ya reservó la cancha">Cancha reservada</span>` : ''}</span>`;
}

function cuandoHtml(d) {
  const [, m, dia] = (d.fecha || '').split('-');
  const meses = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  return h`<div class="desafio__cuando"><span class="dia">${Number(dia) || ''}</span><span class="mes">${meses[Number(m) - 1] || ''}</span><span class="hora">${d.hora ? `${d.hora}${d.horaFlexible ? ' ±' : ''}` : 'hora libre'}</span></div>`;
}

/**
 * renderPorJugar(contenedor, liga, desafios, estado, { uid })
 * estado: { filtro: 'todos'|'mios' } (mutable, se conserva entre repintados).
 */
export function renderPorJugar(contenedor, liga, desafios, estado = {}, ctx = {}) {
  const hoy = hoyLocal();
  const yo = quienSoy();
  const uid = ctx.uid || null;
  const todos = ordenarDesafios(desafios || []);
  const filtro = estado.filtro || 'todos';
  const esMio = (d) => yo && (d.creadorId === yo || d.rivalId === yo || d.aceptadoPorId === yo);
  const visibles = filtro === 'mios' && yo ? todos.filter(esMio) : todos;
  const abiertos = visibles.filter((d) => estadoEfectivo(d, hoy) === 'abierto');
  const acordados = visibles.filter((d) => d.estado === 'acordado');
  const faltan = yo && esFormatoConCalendario(liga.config.formatoLiga) ? rivalesPendientes(liga, yo) : [];

  contenedor.innerHTML = String(h`
    <div class="por-jugar__barra">
      <div class="filtros" role="group" aria-label="Filtrar" style="margin:0">
        <button type="button" class="chip chip--boton ${filtro === 'todos' ? 'activo' : ''}" data-filtro="todos">Todos</button>
        <button type="button" class="chip chip--boton ${filtro === 'mios' ? 'activo' : ''}" data-filtro="mios" ${yo ? '' : raw('disabled title="Aún no sabemos quién eres: carga un resultado o propón un partido"')}>Mis partidos${yo ? h` · ${nombreJugador(liga, yo)}` : ''}</button>
      </div>
      <span class="acciones">
        <button type="button" class="btn btn--sec btn--sm" data-perfil title="Foto y correo para avisos">Mi perfil</button>
        <button type="button" class="btn btn--sm" data-proponer>+ Proponer partido</button>
      </span>
    </div>

    ${faltan.length ? h`
      <div class="tarjeta desafio-faltan">
        <strong>Te falta jugar con:</strong>
        <span class="desafio-faltan__lista">${faltan.map((id) => h`<button type="button" class="chip chip--boton" data-desafiar="${id}" title="Desafiar a ${nombreJugador(liga, id)}">${nombreJugador(liga, id)} ›</button>`)}</span>
      </div>` : ''}

    <h3 class="por-jugar__titulo">Buscan rival <span class="texto-suave">(${abiertos.length})</span></h3>
    ${abiertos.length === 0 ? h`<div class="vacio vacio--compacto"><p>${filtro === 'mios' ? 'No tienes partidos abiertos.' : 'Nadie busca rival por ahora. ¡Propón tú el primero!'}</p></div>` : h`
      <div class="desafios">
        ${abiertos.map((d) => {
          const directo = d.tipo === 'directo';
          const paraMi = directo && yo && d.rivalId === yo;
          const puedo = yo ? puedeAceptar(d, yo, liga, hoy) : { ok: true };
          return h`
          <article class="desafio ${paraMi ? 'desafio--para-mi' : ''}" data-id="${d.id}">
            ${cuandoHtml(d)}
            <div class="desafio__cuerpo">
              <div class="desafio__quien">
                ${avatarHtml(liga, d.creadorId)}
                <span>${directo
                  ? h`<strong>${nombreJugador(liga, d.creadorId)}</strong> desafía a <strong>${nombreJugador(liga, d.rivalId)}</strong>${paraMi ? h` <span class="chip chip--arcilla">¡Es para ti!</span>` : ''}`
                  : h`<strong>${nombreJugador(liga, d.creadorId)}</strong> busca rival`}</span>
              </div>
              ${lugarHtml(liga, d)}
              ${d.nota ? h`<div class="desafio__nota">“${d.nota}”</div>` : ''}
              <div class="desafio__detalle texto-suave">${describirCuando(d)}</div>
            </div>
            <div class="desafio__acciones">
              ${puedeCancelar(d, uid) ? h`<button type="button" class="btn btn--peligro btn--sm" data-cancelar="creador">Cancelar</button>` : h`<button type="button" class="btn btn--verde btn--sm" data-aceptar ${puedo.ok ? '' : raw(`disabled title="${escapeHtml(puedo.motivo)}"`)}>${raw(ICONO_RAQUETA)}Aceptar</button>`}
              <a class="btn btn--fantasma btn--sm" href="${enlaceWhatsApp(textoCompartir(d, liga))}" target="_blank" rel="noopener" title="Compartir por WhatsApp">Compartir</a>
            </div>
          </article>`;
        })}
      </div>`}

    <h3 class="por-jugar__titulo">Acordados <span class="texto-suave">(${acordados.length})</span></h3>
    ${acordados.length === 0 ? h`<div class="vacio vacio--compacto"><p>${filtro === 'mios' ? 'No tienes partidos acordados.' : 'Todavía no hay partidos acordados.'}</p></div>` : h`
      <div class="desafios">
        ${acordados.map((d) => {
          const pasado = d.fecha && d.fecha <= hoy;
          const quien = uid && d.creadoPorUid === uid ? 'creador' : (uid && d.aceptadoPorUid === uid ? 'rival' : null);
          return h`
          <article class="desafio desafio--acordado ${pasado ? 'desafio--jugar' : ''}" data-id="${d.id}">
            ${cuandoHtml(d)}
            <div class="desafio__cuerpo">
              <div class="desafio__quien desafio__vs">
                ${avatarHtml(liga, d.creadorId)}<strong>${nombreJugador(liga, d.creadorId)}</strong>
                <span class="texto-suave">vs</span>
                ${avatarHtml(liga, d.aceptadoPorId, { clase: 'avatar--verde' })}<strong>${nombreJugador(liga, d.aceptadoPorId)}</strong>
              </div>
              ${lugarHtml(liga, d)}
              ${d.nota ? h`<div class="desafio__nota">“${d.nota}”</div>` : ''}
              <div class="desafio__detalle texto-suave">${describirCuando(d)}${pasado ? ' · ¿Ya jugaron? Carguen el resultado.' : ''}</div>
            </div>
            <div class="desafio__acciones">
              <button type="button" class="btn btn--sm ${pasado ? '' : 'btn--sec'}" data-resultado>Cargar resultado</button>
              <a class="btn btn--fantasma btn--sm" href="${enlaceWhatsApp(textoCompartir(d, liga))}" target="_blank" rel="noopener" title="Compartir por WhatsApp">Compartir</a>
              ${quien ? h`<button type="button" class="btn btn--fantasma btn--sm" data-cancelar="${quien}" style="color:var(--error)">Cancelar</button>` : ''}
            </div>
          </article>`;
        })}
      </div>`}
  `);

  $$('[data-filtro]', contenedor).forEach((b) => b.addEventListener('click', () => {
    estado.filtro = b.dataset.filtro;
    renderPorJugar(contenedor, liga, desafios, estado, ctx);
  }));
  $('[data-proponer]', contenedor).addEventListener('click', () => abrirProponerPartido(liga));
  $('[data-perfil]', contenedor).addEventListener('click', () => abrirMiPerfil(liga));
  $$('[data-desafiar]', contenedor).forEach((b) => b.addEventListener('click', () => abrirProponerPartido(liga, { rivalId: b.dataset.desafiar })));

  $$('[data-id]', contenedor).forEach((card) => {
    const d = todos.find((x) => x.id === card.dataset.id);
    if (!d) return;
    const bAceptar = $('[data-aceptar]', card);
    if (bAceptar) bAceptar.addEventListener('click', () => abrirAceptar(liga, d));
    const bResultado = $('[data-resultado]', card);
    if (bResultado) bResultado.addEventListener('click', () => abrirEnvioResultado(liga, { desafio: d }));
    const bCancelar = $('[data-cancelar]', card);
    if (bCancelar) bCancelar.addEventListener('click', async () => {
      const motivo = await pedirTexto({ titulo: d.estado === 'acordado' ? 'Cancelar partido acordado' : 'Retirar propuesta', etiqueta: 'Motivo (opcional, lo verá el otro jugador)', textoOk: 'Cancelar partido', placeholder: 'Ej.: me surgió un imprevisto' });
      if (motivo === null) return;
      try {
        await conAccesoJugador({}, (u) => cancelarDesafio(liga, d, bCancelar.dataset.cancelar, u, motivo));
        toast('Partido cancelado.');
      } catch (e) {
        toast(mensajeError(e), 'error', 5000);
      }
    });
  });
}

/** Diálogo para aceptar un desafío: confirma quién eres y, si hace falta, el PIN. */
async function abrirAceptar(liga, d) {
  const acceso = await accesoGuardado().catch(() => null);
  const yo = quienSoy();
  const activos = (liga.jugadores || []).filter((j) => j.activo !== false && j.id !== d.creadorId);
  const candidatos = d.tipo === 'directo' ? activos.filter((j) => j.id === d.rivalId) : activos;
  const inicial = candidatos.some((j) => j.id === yo) ? yo : (candidatos.length === 1 ? candidatos[0].id : '');
  const dlg = abrirDialogo({
    titulo: 'Aceptar desafío',
    cuerpo: String(h`
      <p style="margin-bottom:12px"><strong>${nombreJugador(liga, d.creadorId)}</strong> propone jugar el <strong>${describirCuando(d)}</strong> en <strong>${nombreLugar(liga.config, d.lugarId)}</strong>.${d.nota ? h` <em>“${d.nota}”</em>` : ''}</p>
      <div class="campo">
        <label for="ac-soy">Soy</label>
        <select id="ac-soy" ${candidatos.length === 1 ? 'disabled' : ''}>
          <option value="">Elegir…</option>
          ${candidatos.map((j) => {
            const p = puedeAceptar(d, j.id, liga);
            return h`<option value="${j.id}" ${j.id === inicial ? 'selected' : ''} ${p.ok ? '' : 'disabled'}>${j.nombre}${p.ok ? '' : ' · ya jugaron'}</option>`;
          })}
        </select>
      </div>
      ${campoPinHtml('ac-pin', Boolean(acceso && acceso.pin))}
      <p class="texto-suave" style="font-size:0.9rem">Al aceptar, el partido queda acordado y se avisa al rival. Si después no pueden, cualquiera de los dos lo cancela desde la misma tarjeta.</p>
      <div class="aviso aviso--error" data-error hidden style="margin-top:10px"></div>
    `),
    botones: [
      { texto: 'Volver', clase: 'btn--sec' },
      {
        texto: raw(`${ICONO_RAQUETA}¡Acepto!`),
        clase: 'btn--verde',
        accion: async (dl) => {
          const err = $('[data-error]', dl);
          err.hidden = true;
          const jugadorId = $('#ac-soy', dl).value;
          const p = puedeAceptar(d, jugadorId, liga);
          if (!p.ok) { err.textContent = p.motivo; err.hidden = false; return false; }
          const pin = leerPin();
          if (!pin && !(acceso && acceso.pin)) { err.textContent = 'Ingresa el PIN de la liga.'; err.hidden = false; return false; }
          try {
            await conAccesoJugador({ pin, jugadorId }, (uid) => aceptarDesafio(liga, d, jugadorId, uid));
            mostrarMatch({ liga, jugador1: d.creadorId, jugador2: jugadorId }).then(() => {
              toast('¡Partido acordado! Carguen el resultado desde la tarjeta cuando jueguen.', 'ok', 5000);
            });
            return true;
          } catch (e) {
            err.textContent = mensajeError(e);
            err.hidden = false;
            return false;
          }
        },
      },
    ],
  });
  const leerPin = montarCampoPin(dlg, 'ac-pin');
}
