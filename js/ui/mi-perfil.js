// "Mi perfil": foto (pública, reducida en el navegador) y correo (privado, para los avisos).

import { h, $, nombreJugador } from '../util.js';
import { abrirDialogo, confirmar, toast } from './components.js';
import { mensajeError, leerContacto } from '../db.js';
import { guardarPerfil } from '../store.js';
import { MAX_FOTO_CARACTERES, MAX_CLAVE, MIN_CLAVE, esEmailValido } from '../core/model.js';
import { comoJugador, cambiarClave, salir, esDemo } from './acceso-jugador.js';
import { requerirIdentidad } from './entrar.js';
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
  const yo = await requerirIdentidad(liga, { motivo: 'Entra una vez y este dispositivo te recordará: podrás proponer partidos, cargar resultados y subir tu foto sin volver a decir quién eres.' });
  if (!yo) return;
  const jugadorId = yo.jugadorId;
  const jugador = (liga.jugadores || []).find((j) => j.id === jugadorId);
  let foto = fotoDe(liga, jugadorId);
  let fotoCambiada = false;

  const dlg = abrirDialogo({
    titulo: 'Mi perfil',
    ancho: 'min(520px, calc(100vw - 32px))',
    cuerpo: String(h`
      <div class="perfil-foto">
        <div data-previa>${avatarHtml(liga, jugadorId, { clase: 'avatar--grande', sinCorona: true })}</div>
        <div class="pila" style="gap:6px">
          <strong style="font-size:1.1rem">${nombreJugador(liga, jugadorId)}</strong>
          <label class="btn btn--sec btn--sm" for="mp-archivo">Elegir foto</label>
          <input id="mp-archivo" type="file" accept="image/*" class="visually-hidden">
          <button type="button" class="btn btn--fantasma btn--sm" data-quitar-foto ${foto ? '' : 'hidden'}>Quitar foto</button>
          <span class="ayuda">Se recorta en cuadrado y se guarda pequeña. La ven todos en la tabla.</span>
        </div>
      </div>
      <div class="campo">
        <label for="mp-email">Correo para avisos <span class="texto-suave" style="font-weight:400">(opcional)</span></label>
        <input id="mp-email" type="email" maxlength="120" autocomplete="email" placeholder="Te avisamos cuando te desafíen o acepten tu partido">
        <span class="ayuda">Solo lo ven los administradores. No sirve para entrar: para eso está tu clave.</span>
      </div>
      <div class="perfil-cuenta">
        <button type="button" class="btn btn--fantasma btn--sm" data-cambiar-clave>Cambiar mi clave</button>
        <button type="button" class="btn btn--fantasma btn--sm" data-salir>Salir de este dispositivo</button>
      </div>
      <div class="aviso aviso--error" data-error hidden></div>
    `),
    botones: [
      { texto: 'Cerrar', clase: 'btn--sec' },
      {
        texto: 'Guardar perfil',
        clase: '',
        accion: async (d) => {
          const err = $('[data-error]', d);
          err.hidden = true;
          const email = $('#mp-email', d).value.trim();
          if (email && !esEmailValido(email)) { err.textContent = 'El correo no es válido.'; err.hidden = false; return false; }
          try {
            const fotoFinal = fotoCambiada ? foto : fotoDe(liga, jugadorId);
            await comoJugador(() => guardarPerfil(jugadorId, { foto: fotoFinal, email }));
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

  const previa = $('[data-previa]', dlg);
  const btnQuitar = $('[data-quitar-foto]', dlg);
  const inputEmail = $('#mp-email', dlg);

  const pintarPrevia = () => {
    previa.innerHTML = foto
      ? String(h`<span class="avatar avatar--grande avatar--foto"><img src="${foto}" alt=""></span>`)
      : String(avatarHtml({ ...liga, perfiles: {} }, jugadorId, { clase: 'avatar--grande', sinCorona: true }));
    btnQuitar.hidden = !foto;
  };

  // El correo ya guardado; si no hay, se propone el contacto de la inscripción cuando es un correo.
  (async () => {
    const c = esDemo() ? null : await leerContacto(jugadorId);
    if (!dlg.open || inputEmail.value) return;
    if (c && c.email) inputEmail.value = c.email;
    else if (jugador && esEmailValido(jugador.contacto || '')) inputEmail.value = jugador.contacto.trim();
  })();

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
  $('[data-cambiar-clave]', dlg).addEventListener('click', abrirCambiarClave);
  $('[data-salir]', dlg).addEventListener('click', async () => {
    const ok = await confirmar({ titulo: 'Salir de este dispositivo', mensaje: 'Este dispositivo dejará de reconocerte. Para volver a entrar necesitarás tu clave personal.', textoOk: 'Salir' });
    if (!ok) return;
    await salir();
    if (dlg.open) dlg.close();
    toast('Saliste de tu perfil en este dispositivo.');
  });
}

function abrirCambiarClave() {
  abrirDialogo({
    titulo: 'Cambiar mi clave',
    ancho: 'min(420px, calc(100vw - 32px))',
    cuerpo: String(h`
      <div class="campo">
        <label for="cc-1">Clave nueva</label>
        <input id="cc-1" type="password" maxlength="${MAX_CLAVE}" autocomplete="new-password">
      </div>
      <div class="campo">
        <label for="cc-2">Repite la clave nueva</label>
        <input id="cc-2" type="password" maxlength="${MAX_CLAVE}" autocomplete="new-password">
        <span class="ayuda">Mínimo ${MIN_CLAVE} caracteres. Tus otros dispositivos te pedirán la clave nueva.</span>
      </div>
      <div class="aviso aviso--error" data-error hidden></div>
    `),
    botones: [
      { texto: 'Cancelar', clase: 'btn--sec' },
      {
        texto: 'Cambiar clave',
        clase: '',
        accion: async (d) => {
          const err = $('[data-error]', d);
          err.hidden = true;
          const nueva = $('#cc-1', d).value;
          if (nueva !== $('#cc-2', d).value) { err.textContent = 'Las dos claves no coinciden.'; err.hidden = false; return false; }
          try {
            await cambiarClave(nueva);
            toast('Clave cambiada.', 'ok');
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
}
