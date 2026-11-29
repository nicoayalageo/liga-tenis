// Instalación como aplicación (Android, iPhone y escritorio) y registro del service worker.

import { h, $$, leerLocal, guardarLocal } from '../util.js';
import { abrirDialogo, toast } from './components.js';

let promptAndroid = null;

function yaInstalada() {
  return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

function esIOS() {
  const ua = navigator.userAgent;
  return /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
}

// Navegadores embebidos (WhatsApp, Instagram…) y Chrome/Firefox en iPhone no siempre ofrecen "Agregar a inicio".
function esSafariIOS() {
  const ua = navigator.userAgent;
  return esIOS() && /safari/i.test(ua) && !/crios|fxios|edgios|fban|fbav|instagram|whatsapp|line\//i.test(ua);
}

function pintar() {
  const instalada = yaInstalada();
  $$('[data-instalar-bloque]').forEach((b) => { b.hidden = instalada; });
  const barra = document.querySelector('[data-instalar-barra]');
  if (barra) barra.hidden = instalada || leerLocal('instalar-oculto', false) === true;
}

const PASOS = {
  android: () => h`
    ${promptAndroid ? h`
      <p style="margin-bottom:12px">Tu teléfono permite instalarla con un toque:</p>
      <p style="margin-bottom:16px"><button type="button" class="btn" data-instalar-ahora>Instalar ahora</button></p>
      <p class="texto-suave" style="font-size:0.9rem;margin-bottom:8px">Si no aparece la ventana de instalación, hazlo a mano:</p>` : ''}
    <ol class="pasos">
      <li>Abre esta página en <strong>Chrome</strong>. Si la abriste desde WhatsApp u otra app: menú <strong>⋮</strong> → <strong>Abrir en Chrome</strong>.</li>
      <li>Toca el menú <strong>⋮</strong> (arriba a la derecha).</li>
      <li>Elige <strong>Instalar aplicación</strong> o <strong>Agregar a la pantalla principal</strong> y confirma.</li>
    </ol>`,
  iphone: () => h`
    <ol class="pasos">
      <li>Abre esta página en <strong>Safari</strong>. Si la abriste desde WhatsApp u otra app: menú <strong>···</strong> → <strong>Abrir en Safari</strong>.</li>
      <li>Toca <strong>Compartir</strong> (el cuadrado con la flecha hacia arriba, abajo en la pantalla).</li>
      <li>Baja y elige <strong>Agregar a pantalla de inicio</strong>.</li>
      <li>Toca <strong>Agregar</strong>.</li>
    </ol>
    ${esIOS() && !esSafariIOS() ? h`<p class="aviso aviso--aviso" style="margin-bottom:12px">Ahora no estás en Safari: abre primero la página ahí.</p>` : ''}`,
};

/** Abre la guía de instalación en la pestaña del sistema pedido ('android' o 'iphone'). */
function abrirGuia(sistema) {
  let actual = sistema === 'iphone' || sistema === 'android' ? sistema : (esIOS() ? 'iphone' : 'android');
  const dlg = abrirDialogo({
    titulo: 'Instalar la app',
    ancho: 'min(460px, calc(100vw - 32px))',
    cuerpo: String(h`
      <div class="segmentos" style="margin-bottom:16px" role="group" aria-label="Tipo de teléfono">
        <label><input type="radio" name="inst-so" value="android" ${actual === 'android' ? 'checked' : ''}> Android</label>
        <label><input type="radio" name="inst-so" value="iphone" ${actual === 'iphone' ? 'checked' : ''}> iPhone</label>
      </div>
      <div data-pasos></div>
      <p class="texto-suave" style="font-size:0.9rem">Queda con su ícono, como cualquier app. La primera vez que la abras, toca <strong>Entrar</strong> y usa tu clave personal.</p>
    `),
    botones: [{ texto: 'Listo', clase: '' }],
  });
  const zona = dlg.querySelector('[data-pasos]');
  const pintarPasos = () => {
    zona.innerHTML = String(PASOS[actual]());
    const ahora = zona.querySelector('[data-instalar-ahora]');
    if (ahora) ahora.addEventListener('click', async () => { if (await instalarAndroid()) dlg.close(); });
  };
  dlg.querySelectorAll('input[name="inst-so"]').forEach((r) => r.addEventListener('change', () => { actual = r.value; pintarPasos(); }));
  pintarPasos();
}

/** Lanza la instalación nativa de Android/Chrome. Devuelve true si el usuario aceptó. */
async function instalarAndroid() {
  if (!promptAndroid) return false;
  const p = promptAndroid;
  promptAndroid = null;
  try {
    await p.prompt();
    const { outcome } = await p.userChoice;
    if (outcome === 'accepted') { toast('Instalando la app…', 'ok'); return true; }
  } catch { /* el navegador no mostró la ventana: quedan los pasos manuales */ }
  return false;
}

async function instalar(sistema) {
  // En Android con instalación directa disponible se evita el paso intermedio.
  if (sistema === 'android' && promptAndroid && !esIOS()) {
    if (await instalarAndroid()) { pintar(); return; }
  }
  abrirGuia(sistema);
}

export function montarInstalacion() {
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(() => { /* sin service worker la página funciona igual */ });
  }
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); promptAndroid = e; pintar(); });
  window.addEventListener('appinstalled', () => { promptAndroid = null; pintar(); });
  $$('[data-instalar]').forEach((b) => b.addEventListener('click', () => instalar(b.dataset.instalar)));
  const cerrar = document.querySelector('[data-instalar-cerrar]');
  if (cerrar) cerrar.addEventListener('click', () => { guardarLocal('instalar-oculto', true); pintar(); });
  pintar();
}
