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

function disponible() {
  return !yaInstalada() && (Boolean(promptAndroid) || esIOS());
}

function pintar() {
  const ver = disponible();
  $$('[data-instalar]').forEach((b) => { b.hidden = !ver; });
  const barra = document.querySelector('[data-instalar-barra]');
  if (barra) barra.hidden = !ver || leerLocal('instalar-oculto', false) === true;
}

function instruccionesIOS() {
  abrirDialogo({
    titulo: 'Instalar en iPhone',
    ancho: 'min(440px, calc(100vw - 32px))',
    cuerpo: String(esSafariIOS() ? h`
      <ol class="pasos">
        <li>Toca el botón <strong>Compartir</strong> de Safari (el cuadrado con la flecha hacia arriba).</li>
        <li>Baja y elige <strong>Agregar a pantalla de inicio</strong>.</li>
        <li>Toca <strong>Agregar</strong>. La liga queda como una app más en tu teléfono.</li>
      </ol>
      <p class="texto-suave" style="font-size:0.9rem">La primera vez que abras la app tendrás que entrar con tu clave personal.</p>` : h`
      <p style="margin-bottom:10px">En iPhone la instalación se hace desde <strong>Safari</strong>.</p>
      <ol class="pasos">
        <li>Abre esta misma página en Safari (si estás en WhatsApp u otra app: menú <strong>···</strong> → <strong>Abrir en Safari</strong>).</li>
        <li>Toca <strong>Compartir</strong> y luego <strong>Agregar a pantalla de inicio</strong>.</li>
      </ol>`),
    botones: [{ texto: 'Entendido', clase: '' }],
  });
}

async function instalar() {
  if (promptAndroid) {
    const p = promptAndroid;
    promptAndroid = null;
    try {
      await p.prompt();
      const { outcome } = await p.userChoice;
      if (outcome === 'accepted') toast('Instalando la app…', 'ok');
    } catch { /* el usuario cerró el aviso */ }
    pintar();
    return;
  }
  if (esIOS()) instruccionesIOS();
}

export function montarInstalacion() {
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(() => { /* sin service worker la página funciona igual */ });
  }
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); promptAndroid = e; pintar(); });
  window.addEventListener('appinstalled', () => { promptAndroid = null; pintar(); });
  $$('[data-instalar]').forEach((b) => b.addEventListener('click', instalar));
  const cerrar = document.querySelector('[data-instalar-cerrar]');
  if (cerrar) cerrar.addEventListener('click', () => { guardarLocal('instalar-oculto', true); pintar(); });
  pintar();
}
