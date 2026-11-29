// Modal para que un jugador proponga un resultado.

import { h, $, fmtFechaHora, nombreJugador } from '../util.js';
import { abrirDialogo, toast } from './components.js';
import { formularioPartido } from './partido-form.js';
import { enviarPropuesta } from '../store.js';
import { suscribirMisPropuestas, mensajeError } from '../db.js';
import { formatScore } from '../core/scoring.js';
import { datosPartidoDesdeDesafio, describirCuando } from '../core/desafios.js';
import { nombreLugar } from '../core/model.js';
import { comoJugador } from './acceso-jugador.js';
import { requerirIdentidad } from './entrar.js';

/**
 * Abre el modal para proponer un resultado a nombre del jugador que entró con su perfil.
 * opciones.desafio: partido acordado desde el que se carga (rival y fecha prellenados, se enlaza al desafío).
 */
export async function abrirEnvioResultado(liga, opciones = {}) {
  const activos = (liga.jugadores || []).filter((j) => j.activo !== false);
  if (activos.length < 2) { toast('Aún no hay suficientes jugadores en la liga.', 'error'); return; }
  const identidad = await requerirIdentidad(liga, { motivo: 'Para cargar un resultado primero entra con tu perfil. Es una sola vez en este dispositivo.' });
  if (!identidad) return;
  const yo = identidad.jugadorId;
  const desafio = opciones.desafio || null;
  const prellenado = desafio ? datosPartidoDesdeDesafio(desafio) : null;
  if (prellenado && ![prellenado.jugador1, prellenado.jugador2].includes(yo)) {
    toast('Este resultado solo lo pueden cargar los dos jugadores del partido.', 'error', 4500);
    return;
  }
  const rival = prellenado ? (prellenado.jugador1 === yo ? prellenado.jugador2 : prellenado.jugador1) : null;
  const dlg = abrirDialogo({
    titulo: 'Cargar resultado',
    ancho: 'min(640px, calc(100vw - 32px))',
    cuerpo: String(h`
      ${desafio ? h`<p class="aviso aviso--ok" style="margin-bottom:14px">Partido acordado: <strong>${nombreJugador(liga, desafio.creadorId)} vs ${nombreJugador(liga, desafio.aceptadoPorId)}</strong> · ${describirCuando(desafio)} · ${nombreLugar(liga.config, desafio.lugarId)}.</p>` : ''}
      <p class="aviso aviso--info" style="margin-bottom:14px">El resultado quedará <strong>pendiente</strong> hasta que el administrador lo apruebe. Recién entonces se verá en la tabla.</p>
      <div data-form></div>
      <div class="aviso aviso--error" data-error hidden></div>
    `),
    botones: [
      { texto: 'Cancelar', clase: 'btn--sec' },
      {
        texto: 'Enviar para aprobación',
        clase: '',
        accion: async (d) => {
          const err = $('[data-error]', d);
          err.hidden = true;
          const v = form.validar();
          if (!v.ok) { err.textContent = v.errores[0]; err.hidden = false; return false; }
          try {
            const datos = { ...form.leer(), ...(desafio ? { desafioId: desafio.id } : {}) };
            await comoJugador(({ uid }) => enviarPropuesta(liga, datos, uid, yo));
            toast('Resultado enviado. El administrador lo revisará.', 'ok', 4500);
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
  const form = formularioPartido($('[data-form]', dlg), {
    liga,
    modo: 'jugador',
    fijarJugador1: yo,
    fijarJugador2: rival,
    fechaInicial: prellenado ? prellenado.fecha : null,
  });
  form.enfocar();
}

/** Muestra el estado de los envíos de este navegador. */
export function montarMisEnvios(contenedor, obtenerLiga) {
  let unsub = null;
  const pintar = (lista) => {
    const liga = obtenerLiga();
    if (!lista.length || !liga) { contenedor.hidden = true; return; }
    contenedor.hidden = false;
    const etiqueta = { pendiente: ['chip--ocre', 'Pendiente'], aprobada: ['chip--exito', 'Aprobada'], rechazada: ['chip--error', 'Rechazada'] };
    contenedor.innerHTML = String(h`
      <div class="tarjeta">
        <h3 style="margin-bottom:8px">Tus envíos</h3>
        <ul class="lista-simple">
          ${lista.slice(0, 8).map((p) => h`
            <li>
              <span class="texto">${nombreJugador(liga, p.jugador1)} vs ${nombreJugador(liga, p.jugador2)} · <span class="mono">${formatScore(p)}</span>
                <small>${p.fecha}${p.creadoEn ? h` · enviado ${fmtFechaHora(p.creadoEn)}` : ''}${p.motivoRechazo ? h` · ${p.motivoRechazo}` : ''}</small></span>
              <span class="chip ${etiqueta[p.estadoPropuesta]?.[0] || ''}">${etiqueta[p.estadoPropuesta]?.[1] || p.estadoPropuesta}</span>
            </li>`)}
        </ul>
      </div>`);
  };
  return {
    conectar(uid) {
      if (unsub) unsub();
      unsub = suscribirMisPropuestas(uid, pintar, () => {});
    },
    repintar() { /* se repinta en la próxima emisión */ },
  };
}
