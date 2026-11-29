// Modal para publicar un partido a convenir: cuándo y dónde puede jugar un jugador, abierto o dirigido a un rival.

import { h, $, $$ } from '../util.js';
import { abrirDialogo, toast } from './components.js';
import { mensajeError } from '../db.js';
import { crearDesafio } from '../store.js';
import { hoyLocal, LUGAR_CONVENIR } from '../core/model.js';
import { validarDesafio, rivalesElegibles, TIPOS_DESAFIO } from '../core/desafios.js';
import { canAddMatch } from '../core/fixtures.js';
import { quienSoy, accesoGuardado, conAccesoJugador, campoPinHtml, montarCampoPin } from './acceso-jugador.js';

/**
 * opciones: { rivalId } para abrir directamente como desafío a ese rival.
 */
export async function abrirProponerPartido(liga, opciones = {}) {
  const activos = (liga.jugadores || []).filter((j) => j.activo !== false);
  if (activos.length < 2) { toast('Aún no hay suficientes jugadores en la liga.', 'error'); return; }
  const acceso = await accesoGuardado().catch(() => null);
  const yo = quienSoy();
  const soyValido = activos.some((j) => j.id === yo) ? yo : '';
  const lugares = liga.config.lugares || [];
  const tipoInicial = opciones.rivalId ? 'directo' : 'abierto';

  const dlg = abrirDialogo({
    titulo: 'Proponer partido',
    ancho: 'min(640px, calc(100vw - 32px))',
    cuerpo: String(h`
      <p class="aviso aviso--info" style="margin-bottom:14px">Publica cuándo y dónde puedes jugar. Cuando otro jugador acepte, el partido quedará <strong>acordado</strong> y podrán cargar el resultado desde ahí.</p>
      <div class="fila">
        <div class="campo">
          <label for="pp-soy">Soy</label>
          <select id="pp-soy">
            <option value="">Elegir…</option>
            ${activos.map((j) => h`<option value="${j.id}" ${j.id === soyValido ? 'selected' : ''}>${j.nombre}</option>`)}
          </select>
        </div>
        <div class="campo">
          <span class="etiqueta">Rival</span>
          <div class="segmentos">
            ${Object.entries(TIPOS_DESAFIO).map(([id, t]) => h`<label><input type="radio" name="pp-tipo" value="${id}" ${id === tipoInicial ? 'checked' : ''}> ${id === 'abierto' ? 'Cualquiera' : 'Elegir rival'}</label>`)}
          </div>
          <span class="ayuda" data-tipo-desc></span>
        </div>
      </div>
      <div class="campo" data-bloque-rival hidden>
        <label for="pp-rival">Desafío a</label>
        <select id="pp-rival"><option value="">Elegir…</option></select>
        <span class="ayuda">Solo aparecen los rivales con los que aún te falta jugar.</span>
      </div>
      <div class="fila">
        <div class="campo">
          <label for="pp-fecha">Día</label>
          <input id="pp-fecha" type="date" min="${hoyLocal()}" value="${hoyLocal()}">
        </div>
        <div class="campo">
          <label for="pp-hora">Hora (opcional)</label>
          <input id="pp-hora" type="time" step="300">
          <label style="font-weight:400;font-size:0.9rem"><input type="checkbox" id="pp-flex"> Hora aproximada, se puede mover</label>
        </div>
      </div>
      <div class="campo">
        <label for="pp-lugar">Lugar</label>
        <select id="pp-lugar">
          ${lugares.map((l) => h`<option value="${l.id}">${l.nombre}${l.detalle ? ` · ${l.detalle}` : ''}</option>`)}
          <option value="${LUGAR_CONVENIR}" ${lugares.length ? '' : 'selected'}>A convenir</option>
        </select>
        ${lugares.length ? '' : h`<span class="ayuda">El administrador aún no cargó lugares de juego.</span>`}
        <label data-bloque-reservada style="font-weight:400;font-size:0.9rem;margin-top:4px"><input type="checkbox" id="pp-reservada"> Ya reservé la cancha</label>
      </div>
      <div class="campo">
        <label for="pp-nota">Nota (opcional)</label>
        <input id="pp-nota" type="text" maxlength="200" placeholder="Ej.: llevo pelotas, puedo también el domingo…">
      </div>
      ${campoPinHtml('pp-pin', Boolean(acceso && acceso.pin))}
      <div class="aviso aviso--error" data-error hidden></div>
    `),
    botones: [
      { texto: 'Cancelar', clase: 'btn--sec' },
      {
        texto: 'Publicar',
        clase: '',
        accion: async (d) => {
          const err = $('[data-error]', d);
          err.hidden = true;
          const datos = leer();
          const v = validarDesafio(datos, liga);
          if (!v.ok) { err.textContent = v.motivo; err.hidden = false; return false; }
          const pin = leerPin();
          if (!pin && !(acceso && acceso.pin)) { err.textContent = 'Ingresa el PIN de la liga.'; err.hidden = false; return false; }
          try {
            await conAccesoJugador({ pin, jugadorId: datos.creadorId }, (uid) => crearDesafio(liga, datos, uid));
            toast(datos.tipo === 'directo' ? 'Desafío enviado. Cuando tu rival acepte, quedará acordado.' : 'Partido publicado. Cuando alguien acepte, quedará acordado.', 'ok', 4500);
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

  const selSoy = $('#pp-soy', dlg);
  const selRival = $('#pp-rival', dlg);
  const bloqueRival = $('[data-bloque-rival]', dlg);
  const descTipo = $('[data-tipo-desc]', dlg);
  const leerPin = montarCampoPin(dlg, 'pp-pin');
  const tipo = () => $('input[name="pp-tipo"]:checked', dlg).value;

  function actualizarRivales() {
    const yoId = selSoy.value;
    const actual = selRival.value || opciones.rivalId || '';
    const elegibles = yoId ? new Set(rivalesElegibles(liga, yoId)) : new Set();
    selRival.innerHTML = String(h`<option value="">Elegir…</option>${activos.filter((j) => j.id !== yoId).map((j) => {
      const ok = elegibles.has(j.id);
      const motivo = !ok && yoId ? canAddMatch(liga, yoId, j.id).motivo : '';
      return h`<option value="${j.id}" ${ok ? '' : 'disabled'} ${actual === j.id && ok ? 'selected' : ''}>${j.nombre}${ok ? '' : ` · ${/ya jugaron/.test(motivo) ? 'ya jugaron' : 'no disponible'}`}</option>`;
    })}`);
  }

  function actualizarTipo() {
    const directo = tipo() === 'directo';
    bloqueRival.hidden = !directo;
    descTipo.textContent = TIPOS_DESAFIO[tipo()].desc;
  }

  function leer() {
    return {
      tipo: tipo(),
      creadorId: selSoy.value,
      rivalId: tipo() === 'directo' ? selRival.value : null,
      fecha: $('#pp-fecha', dlg).value,
      hora: $('#pp-hora', dlg).value,
      horaFlexible: $('#pp-flex', dlg).checked,
      lugarId: $('#pp-lugar', dlg).value,
      canchaReservada: $('#pp-reservada', dlg).checked,
      nota: $('#pp-nota', dlg).value,
    };
  }

  const selLugar = $('#pp-lugar', dlg);
  const actualizarReservada = () => { $('[data-bloque-reservada]', dlg).hidden = selLugar.value === LUGAR_CONVENIR; };
  selLugar.addEventListener('change', actualizarReservada);
  actualizarReservada();
  selSoy.addEventListener('change', actualizarRivales);
  $$('input[name="pp-tipo"]', dlg).forEach((r) => r.addEventListener('change', actualizarTipo));
  actualizarRivales();
  actualizarTipo();
  (soyValido ? (tipo() === 'directo' ? selRival : $('#pp-fecha', dlg)) : selSoy).focus();
}
