// Administración de los partidos a convenir: ver, cancelar e ingresar el resultado de los acordados.

import { h, $, $$, nombreJugador, fmtFechaHora } from '../util.js';
import { pedirTexto, toast } from './components.js';
import { cancelarDesafio } from '../store.js';
import { mensajeError } from '../db.js';
import { nombreLugar, hoyLocal } from '../core/model.js';
import { estadoEfectivo, ordenarDesafios, describirCuando, datosPartidoDesdeDesafio, ESTADOS_DESAFIO } from '../core/desafios.js';
import { abrirFormularioPartido } from './admin-resultados.js';

const CHIP = { abierto: 'chip--verde', acordado: 'chip--exito', jugado: 'chip--arcilla', cancelado: 'chip--error', vencido: 'chip--ocre' };

function quienes(liga, d) {
  if (d.estado === 'acordado' || d.estado === 'jugado') return `${nombreJugador(liga, d.creadorId)} vs ${nombreJugador(liga, d.aceptadoPorId)}`;
  if (d.tipo === 'directo') return `${nombreJugador(liga, d.creadorId)} desafía a ${nombreJugador(liga, d.rivalId)}`;
  return `${nombreJugador(liga, d.creadorId)} busca rival`;
}

export function renderDesafiosAdmin(contenedor, ctx) {
  const { liga, actor } = ctx;
  const hoy = hoyLocal();
  const todos = ordenarDesafios(ctx.desafios || []);
  const activos = todos.filter((d) => ['abierto', 'acordado'].includes(d.estado));
  const historicos = todos.filter((d) => !['abierto', 'acordado'].includes(d.estado)).reverse();
  const modoAcuerdo = liga.config.modoPartidos === 'acuerdo';

  const tarjeta = (d) => {
    const est = estadoEfectivo(d, hoy);
    return h`
      <article class="tarjeta propuesta ${est === 'vencido' ? 'propuesta--invalida' : ''}" data-id="${d.id}">
        <div class="propuesta__cab">
          <strong>${quienes(liga, d)}</strong>
          <span class="chip ${CHIP[est] || ''}">${ESTADOS_DESAFIO[est]?.label || est}</span>
        </div>
        <div>${describirCuando(d)} · ${nombreLugar(liga.config, d.lugarId)}${d.nota ? h` · <em>“${d.nota}”</em>` : ''}</div>
        <div class="texto-suave" style="font-size:0.85rem;margin-top:4px">
          ${d.creadoEn ? h`Publicado ${fmtFechaHora(d.creadoEn)}` : ''}${d.aceptadoEn ? h` · aceptado ${fmtFechaHora(d.aceptadoEn)}` : ''}${d.motivoCancel ? h` · motivo: ${d.motivoCancel}` : ''}${d.canceladoPor ? h` · canceló: ${d.canceladoPor}` : ''}
        </div>
        ${['abierto', 'acordado'].includes(d.estado) ? h`
          <div class="acciones" style="margin-top:10px">
            ${d.estado === 'acordado' ? h`<button type="button" class="btn btn--verde btn--sm" data-resultado>Ingresar resultado</button>` : ''}
            <button type="button" class="btn btn--peligro btn--sm" data-cancelar>${est === 'vencido' ? 'Cerrar (venció)' : 'Cancelar'}</button>
          </div>` : ''}
      </article>`;
  };

  contenedor.innerHTML = String(h`
    ${!modoAcuerdo ? h`<p class="aviso aviso--aviso" style="margin-bottom:12px">La liga está en modo <strong>calendario por jornadas</strong>. Para que los jugadores propongan partidos, activa "Partidos a convenir" en Configuración → Organización de los partidos.</p>` : ''}
    <div class="seccion__cabecera"><h2>Abiertos y acordados</h2><span class="seccion__sub">${activos.length === 0 ? 'Nada pendiente' : `${activos.length} en curso`}</span></div>
    ${activos.length === 0 ? h`<div class="vacio"><h3>Sin partidos por jugar</h3><p>Cuando un jugador proponga un partido aparecerá aquí.</p></div>` : h`<div class="pila" style="margin-bottom:24px">${activos.map(tarjeta)}</div>`}
    ${historicos.length ? h`
      <details class="jornada" style="margin-top:16px">
        <summary><span>Jugados, cancelados y vencidos</span><span class="jornada__progreso">${historicos.length}</span></summary>
        <div class="jornada__cuerpo"><div class="pila">${historicos.slice(0, 50).map(tarjeta)}</div></div>
      </details>` : ''}
  `);

  $$('[data-id]', contenedor).forEach((card) => {
    const d = todos.find((x) => x.id === card.dataset.id);
    if (!d) return;
    const bRes = $('[data-resultado]', card);
    if (bRes) bRes.addEventListener('click', () => {
      const datos = datosPartidoDesdeDesafio(d);
      abrirFormularioPartido(ctx, null, { fijarJugador1: datos.jugador1, fijarJugador2: datos.jugador2, fechaInicial: datos.fecha, desafioId: d.id });
    });
    const bCan = $('[data-cancelar]', card);
    if (bCan) bCan.addEventListener('click', async () => {
      const motivo = await pedirTexto({ titulo: 'Cancelar partido', etiqueta: 'Motivo (opcional, lo verán los jugadores)', textoOk: 'Cancelar partido', placeholder: 'Ej.: venció sin rival' });
      if (motivo === null) return;
      try {
        await cancelarDesafio(liga, d, 'admin', null, motivo, actor);
        toast('Partido cancelado.');
      } catch (e) {
        toast(mensajeError(e), 'error');
      }
    });
  });
}
