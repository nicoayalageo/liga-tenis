// Diálogo "Entrar": el jugador elige quién es y escribe su clave personal (o la crea la primera vez).

import { h, $ } from '../util.js';
import { abrirDialogo, toast } from './components.js';
import { mensajeError } from '../db.js';
import { identidad, entrar, tieneClave, quienSoy } from './acceso-jugador.js';
import { MIN_CLAVE, MAX_CLAVE } from '../core/model.js';

/** Abre el diálogo y resuelve con la identidad ({ uid, jugadorId }) o null si se cerró sin entrar. */
export function abrirEntrar(liga, { motivo = '' } = {}) {
  const activos = (liga.jugadores || []).filter((j) => j.activo !== false);
  if (!activos.length) { toast('Aún no hay jugadores en la liga.', 'error'); return Promise.resolve(null); }
  const recordado = quienSoy();
  const inicial = activos.some((j) => j.id === recordado) ? recordado : '';

  return new Promise((resolver) => {
    let resultado = null;
    const dlg = abrirDialogo({
      titulo: 'Entrar con mi perfil',
      ancho: 'min(460px, calc(100vw - 32px))',
      cuerpo: String(h`
        ${motivo ? h`<p class="aviso aviso--info" style="margin-bottom:14px">${motivo}</p>` : ''}
        <div class="campo">
          <label for="en-soy">Soy</label>
          <select id="en-soy">
            <option value="">Elegir…</option>
            ${activos.map((j) => h`<option value="${j.id}" ${j.id === inicial ? 'selected' : ''}>${j.nombre}</option>`)}
          </select>
          <span class="ayuda">¿No estás en la lista? Cierra esta ventana y usa <strong>Inscribirme</strong>.</span>
        </div>
        <div data-paso hidden>
          <p class="texto-suave" style="font-size:0.92rem;margin-bottom:12px" data-explica></p>
          <div class="campo" data-campo-pin>
            <label for="en-pin">PIN de la liga</label>
            <input id="en-pin" type="password" inputmode="numeric" autocomplete="off" maxlength="20" placeholder="Te lo entrega el administrador">
          </div>
          <div class="campo">
            <label for="en-clave" data-etiqueta-clave>Tu clave personal</label>
            <input id="en-clave" type="password" maxlength="${MAX_CLAVE}" autocomplete="current-password">
          </div>
          <div class="campo" data-campo-repetir>
            <label for="en-clave2">Repite tu clave</label>
            <input id="en-clave2" type="password" maxlength="${MAX_CLAVE}" autocomplete="new-password">
            <span class="ayuda">Mínimo ${MIN_CLAVE} caracteres. No uses la clave de tu correo ni del banco.</span>
          </div>
        </div>
        <div class="aviso aviso--error" data-error hidden></div>
      `),
      botones: [
        { texto: 'Cancelar', clase: 'btn--sec' },
        {
          texto: 'Entrar',
          clase: '',
          accion: async (d) => {
            const err = $('[data-error]', d);
            const falla = (m) => { err.textContent = m; err.hidden = false; return false; };
            err.hidden = true;
            const jugadorId = $('#en-soy', d).value;
            if (!jugadorId) return falla('Elige quién eres.');
            const clave = $('#en-clave', d).value;
            const nueva = !tieneClave(liga, jugadorId);
            if (nueva && clave !== $('#en-clave2', d).value) return falla('Las dos claves no coinciden.');
            try {
              resultado = await entrar(liga, { jugadorId, clave, pin: nueva ? $('#en-pin', d).value : '' });
              toast(nueva ? 'Listo: clave creada. Este dispositivo ya te reconoce.' : '¡Hola de nuevo!', 'ok', 3500);
              return true;
            } catch (e) {
              return falla(mensajeError(e));
            }
          },
        },
      ],
      alCerrar: () => resolver(resultado),
    });

    const selSoy = $('#en-soy', dlg);
    const paso = $('[data-paso]', dlg);
    const actualizar = () => {
      const id = selSoy.value;
      paso.hidden = !id;
      if (!id) return;
      const nueva = !tieneClave(liga, id);
      $('[data-campo-pin]', dlg).hidden = !nueva;
      $('[data-campo-repetir]', dlg).hidden = !nueva;
      $('[data-etiqueta-clave]', dlg).textContent = nueva ? 'Crea tu clave personal' : 'Tu clave personal';
      $('#en-clave', dlg).autocomplete = nueva ? 'new-password' : 'current-password';
      $('[data-explica]', dlg).textContent = nueva
        ? 'Es tu primera vez: con el PIN de la liga creas una clave solo tuya. Después este dispositivo te recordará y en otros bastará con tu clave.'
        : 'Escribe tu clave. ¿La olvidaste? Pídele al administrador que la reinicie.';
    };
    selSoy.addEventListener('change', () => { actualizar(); if (selSoy.value) $(tieneClave(liga, selSoy.value) ? '#en-clave' : '#en-pin', dlg).focus(); });
    actualizar();
    if (inicial) $(tieneClave(liga, inicial) ? '#en-clave' : '#en-pin', dlg).focus(); else selSoy.focus();
  });
}

/** Devuelve la identidad del jugador; si aún no entró, abre el diálogo y espera. null si lo cierra. */
export async function requerirIdentidad(liga, opciones = {}) {
  const yo = await identidad().catch(() => null);
  const activo = yo && (liga.jugadores || []).some((j) => j.id === yo.jugadorId && j.activo !== false);
  if (activo) return yo;
  return abrirEntrar(liga, opciones);
}
