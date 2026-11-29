// "Mi perfil": foto (pública, reducida en el navegador) y correo (privado, para los avisos).

import { h, $, nombreJugador } from '../util.js';
import { abrirDialogo, toast } from './components.js';
import { mensajeError, leerContacto } from '../db.js';
import { guardarPerfil } from '../store.js';
import { MAX_FOTO_CARACTERES, esEmailValido } from '../core/model.js';
import { quienSoy, accesoGuardado, conAccesoJugador, fijarJugadorAcceso, campoPinHtml, montarCampoPin } from './acceso-jugador.js';
import { avatarHtml, fotoDe } from './avatar.js';

const LADO = 192;

/** Reduce una imagen a un cuadrado de LADO px (recorte centrado) y devuelve un data URL JPEG acotado. */
export async function reducirImagen(archivo) {
  if (!archivo || !/^image\//.test(archivo.type)) throw new Error('Elige una imagen (JPG, PNG o WebP).');
  let fuente;
  try {
    fuente = await createImageBitmap(archivo, { imageOrientation: 'from-image' });
  } catch {
    fuente = await new Promise((ok, falla) => {
      const img = new Image();
      img.onload = () => ok(img);
      img.onerror = () => falla(new Error('No se pudo leer la imagen.'));
      img.src = URL.createObjectURL(archivo);
    });
  }
  const w = fuente.width;
  const hgt = fuente.height;
  const lado = Math.min(w, hgt);
  const canvas = document.createElement('canvas');
  canvas.width = LADO;
  canvas.height = LADO;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(fuente, (w - lado) / 2, (hgt - lado) / 2, lado, lado, 0, 0, LADO, LADO);
  if (fuente.close) fuente.close();
  let calidad = 0.85;
  let salida = canvas.toDataURL('image/jpeg', calidad);
  while (salida.length > MAX_FOTO_CARACTERES && calidad > 0.4) {
    calidad -= 0.1;
    salida = canvas.toDataURL('image/jpeg', calidad);
  }
  if (salida.length > MAX_FOTO_CARACTERES) throw new Error('La foto sigue siendo muy pesada. Prueba con otra.');
  return salida;
}

export async function abrirMiPerfil(liga) {
  const activos = (liga.jugadores || []).filter((j) => j.activo !== false);
  if (!activos.length) { toast('Aún no hay jugadores en la liga.', 'error'); return; }
  const acceso = await accesoGuardado().catch(() => null);
  const yo = quienSoy();
  const inicial = activos.some((j) => j.id === yo) ? yo : '';
  let foto = inicial ? fotoDe(liga, inicial) : null;
  let fotoCambiada = false;

  const dlg = abrirDialogo({
    titulo: 'Mi perfil',
    ancho: 'min(520px, calc(100vw - 32px))',
    cuerpo: String(h`
      <div class="campo">
        <label for="mp-soy">Soy</label>
        <select id="mp-soy">
          <option value="">Elegir…</option>
          ${activos.map((j) => h`<option value="${j.id}" ${j.id === inicial ? 'selected' : ''}>${j.nombre}</option>`)}
        </select>
      </div>
      <div class="perfil-foto">
        <div data-previa>${inicial ? avatarHtml(liga, inicial, { clase: 'avatar--grande', sinCorona: true }) : h`<span class="avatar avatar--grande">?</span>`}</div>
        <div class="pila" style="gap:6px">
          <label class="btn btn--sec btn--sm" for="mp-archivo">Elegir foto</label>
          <input id="mp-archivo" type="file" accept="image/*" class="visually-hidden">
          <button type="button" class="btn btn--fantasma btn--sm" data-quitar-foto ${foto ? '' : 'hidden'}>Quitar foto</button>
          <span class="ayuda">Se recorta en cuadrado y se guarda pequeña. La ven todos en la tabla.</span>
        </div>
      </div>
      <div class="campo">
        <label for="mp-email">Correo para avisos <span class="texto-suave" style="font-weight:400">(opcional)</span></label>
        <input id="mp-email" type="email" maxlength="120" autocomplete="email" placeholder="Te avisamos cuando te desafíen o acepten tu partido">
        <span class="ayuda">Solo lo ven los administradores.</span>
      </div>
      ${campoPinHtml('mp-pin', Boolean(acceso && acceso.pin))}
      <div class="aviso aviso--error" data-error hidden></div>
    `),
    botones: [
      { texto: 'Cancelar', clase: 'btn--sec' },
      {
        texto: 'Guardar perfil',
        clase: '',
        accion: async (d) => {
          const err = $('[data-error]', d);
          err.hidden = true;
          const jugadorId = $('#mp-soy', d).value;
          if (!jugadorId) { err.textContent = 'Elige quién eres.'; err.hidden = false; return false; }
          const email = $('#mp-email', d).value.trim();
          if (email && !esEmailValido(email)) { err.textContent = 'El correo no es válido.'; err.hidden = false; return false; }
          const pin = leerPin();
          if (!pin && !(acceso && acceso.pin)) { err.textContent = 'Ingresa el PIN de la liga.'; err.hidden = false; return false; }
          try {
            const fotoFinal = fotoCambiada ? foto : fotoDe(liga, jugadorId);
            await conAccesoJugador({ pin, jugadorId }, (uid, acc) => guardarPerfil(uid, acc.pin, jugadorId, { foto: fotoFinal, email }));
            fijarJugadorAcceso(jugadorId);
            document.dispatchEvent(new CustomEvent('liga:perfil'));
            toast('Perfil guardado.', 'ok');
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

  const leerPin = montarCampoPin(dlg, 'mp-pin');
  const selSoy = $('#mp-soy', dlg);
  const previa = $('[data-previa]', dlg);
  const btnQuitar = $('[data-quitar-foto]', dlg);
  const inputEmail = $('#mp-email', dlg);

  const pintarPrevia = () => {
    const id = selSoy.value;
    previa.innerHTML = foto
      ? String(h`<span class="avatar avatar--grande avatar--foto"><img src="${foto}" alt=""></span>`)
      : (id ? String(avatarHtml({ ...liga, perfiles: {} }, id, { clase: 'avatar--grande', sinCorona: true })) : '<span class="avatar avatar--grande">?</span>');
    btnQuitar.hidden = !foto;
  };

  async function cargarEmail(id) {
    inputEmail.value = '';
    if (!id || !acceso || acceso.jugadorId !== id) return;
    const c = await leerContacto(id);
    if (c && c.email && selSoy.value === id) inputEmail.value = c.email;
  }

  selSoy.addEventListener('change', () => {
    if (!fotoCambiada) foto = fotoDe(liga, selSoy.value);
    pintarPrevia();
    cargarEmail(selSoy.value);
  });
  $('#mp-archivo', dlg).addEventListener('change', async (e) => {
    const archivo = e.target.files && e.target.files[0];
    if (!archivo) return;
    try {
      foto = await reducirImagen(archivo);
      fotoCambiada = true;
      pintarPrevia();
    } catch (ex) {
      toast(ex.message || 'No se pudo procesar la imagen.', 'error');
    }
    e.target.value = '';
  });
  btnQuitar.addEventListener('click', () => { foto = null; fotoCambiada = true; pintarPrevia(); });
  cargarEmail(inicial);
  if (!inicial) selSoy.focus();
}
