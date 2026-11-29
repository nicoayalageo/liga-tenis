// Página pública: carga la liga en tiempo real y renderiza cada sección.

import { $, $$, h, hace, fmtFechaHora } from './util.js';
import { aplicarTema, montarBotonTema } from './theme.js';
import { FIREBASE_CONFIGURADO, suscribirLiga, suscribirDesafiosActivos, mensajeError, getAuthInstance } from './db.js';
import { renderTabla } from './ui/tabla.js';
import { renderResultados } from './ui/resultados.js';
import { renderCalendario } from './ui/calendario.js';
import { renderPlayoffs } from './ui/playoffs.js';
import { renderJugadores } from './ui/jugadores.js';
import { abrirEnvioResultado, montarMisEnvios } from './ui/enviar-resultado.js';
import { abrirInscripcion, montarMiInscripcion } from './ui/inscripcion.js';
import { renderPorJugar } from './ui/por-jugar.js';
import { abrirProponerPartido } from './ui/proponer-partido.js';
import { pendientes, esFormatoConCalendario, crucesPendientesSinCalendario } from './core/fixtures.js';
import { FORMATOS_LIGA, FORMATOS_PARTIDO } from './core/formats.js';
import { toast } from './ui/components.js';
import { montarPlegables } from './ui/plegables.js';
import { montarInstalacion } from './ui/instalar.js';
import { abrirMiPerfil } from './ui/mi-perfil.js';
import { quienSoy, identidad, activarDemo } from './ui/acceso-jugador.js';
import { avatarHtml } from './ui/avatar.js';

aplicarTema();
montarBotonTema($('[data-tema]'));
montarPlegables($('#contenido'));
montarInstalacion();

let liga = null;
let meta = null;
let desafios = [];
const estadoResultados = { filtro: '' };
const estadoPorJugar = { filtro: 'todos' };
const misEnvios = montarMisEnvios($('#mis-envios'), () => liga);
const miInscripcion = montarMiInscripcion($('#mi-inscripcion'));

function pintarCabecera() {
  const c = liga.config;
  $('#titulo').textContent = c.nombre;
  document.title = `${c.nombre} · Tabla y resultados`;
  $('#temporada').textContent = c.temporada ? `Temporada ${c.temporada}` : 'Liga de tenis en arcilla';
  $('#lema').textContent = c.lema || '';
  $('#formato').textContent = `${FORMATOS_LIGA[c.formatoLiga]?.label || ''} · ${FORMATOS_PARTIDO[c.formatoPartido]?.label || ''}`;
  const jugados = (liga.partidos || []).length;
  let faltan = null;
  if (esFormatoConCalendario(c.formatoLiga)) {
    faltan = modoAcuerdo() || !c.calendario
      ? crucesPendientesSinCalendario(liga).reduce((n, x) => n + x.faltan, 0)
      : pendientes(liga).length;
  }
  const activos = (liga.jugadores || []).filter((j) => j.activo !== false).length;
  $('#stats').innerHTML = String(h`
    <div class="stat"><div class="stat__valor">${activos}</div><div class="stat__etiqueta">Jugadores</div></div>
    <div class="stat"><div class="stat__valor">${jugados}</div><div class="stat__etiqueta">Partidos</div></div>
    ${faltan !== null ? h`<div class="stat"><div class="stat__valor">${faltan}</div><div class="stat__etiqueta">Por jugar</div></div>` : ''}
  `);
  pintarActualizado();
}

function pintarActualizado() {
  const el = $('#actualizado');
  if (!meta || !meta.ultimaActualizacion) { el.textContent = 'En vivo'; return; }
  el.textContent = `Actualizado ${hace(meta.ultimaActualizacion)}`;
  el.title = fmtFechaHora(meta.ultimaActualizacion);
}
setInterval(pintarActualizado, 60000);

function modoAcuerdo() {
  return Boolean(liga) && liga.config.modoPartidos === 'acuerdo';
}

function pintarPorJugar() {
  if (!liga || !liga.config.configurada) return;
  const activo = modoAcuerdo();
  $('#por-jugar').hidden = !activo;
  $('[href="#por-jugar"]').parentElement.hidden = !activo;
  $$('[data-proponer-partido]').forEach((b) => { b.hidden = !activo; });
  if (activo) renderPorJugar($('#por-jugar-lista'), liga, desafios, estadoPorJugar);
}

// Acceso a "Mi perfil" en la barra superior: muestra la foto y el nombre del jugador de este navegador.
function pintarMiPerfil() {
  const activos = liga && liga.config.configurada ? (liga.jugadores || []).filter((j) => j.activo !== false) : [];
  const yo = activos.find((j) => j.id === quienSoy());
  $$('[data-mi-perfil]').forEach((boton) => {
    boton.hidden = activos.length === 0;
    if (boton.hidden) return;
    boton.classList.toggle('perfil-acceso--anonimo', !yo);
    boton.innerHTML = yo
      ? String(h`${avatarHtml(liga, yo.id)}<span class="perfil-acceso__nombre">${yo.nombre.split(' ')[0]}</span>`)
      : String(h`<span class="avatar perfil-acceso__anonimo" aria-hidden="true">?</span><span class="perfil-acceso__nombre">Entrar</span>`);
    boton.title = yo ? `Mi perfil: ${yo.nombre}` : 'Entra con tu perfil: una sola vez en este dispositivo';
    boton.setAttribute('aria-label', boton.title);
  });
}
$$('[data-mi-perfil]').forEach((b) => b.addEventListener('click', () => { if (liga) abrirMiPerfil(liga); }));
document.addEventListener('liga:perfil', () => { pintarMiPerfil(); pintarPorJugar(); });

function pintar() {
  if (!liga) return;
  pintarMiPerfil();
  $('#cargando').hidden = true;
  if (!liga.config.configurada) {
    $('#sin-configurar').hidden = false;
    $('#contenido').hidden = true;
    $('#titulo').textContent = 'Liga de Tenis';
    return;
  }
  $('#sin-configurar').hidden = true;
  $('#contenido').hidden = false;
  pintarCabecera();
  renderTabla($('#tabla'), liga);
  renderResultados($('#resultados'), liga, estadoResultados);
  // En el modo "a convenir" el calendario por jornadas no se muestra (se conserva en la configuración).
  const conCalendario = esFormatoConCalendario(liga.config.formatoLiga) && !modoAcuerdo();
  $('#calendario').hidden = !conCalendario;
  $('[href="#calendario"]').parentElement.hidden = !conCalendario;
  if (conCalendario) renderCalendario($('#calendario-lista'), liga);
  pintarPorJugar();
  renderPlayoffs($('#playoffs-llave'), $('#playoffs'), liga);
  $('[href="#playoffs"]').parentElement.hidden = $('#playoffs').hidden;
  renderJugadores($('#jugadores'), liga);
}

function montarNavegacion() {
  const enlaces = $$('.nav__lista a');
  const secciones = enlaces.map((a) => $(a.getAttribute('href'))).filter(Boolean);
  const obs = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (e.isIntersecting) {
        enlaces.forEach((a) => a.classList.toggle('activo', a.getAttribute('href') === `#${e.target.id}`));
      }
    });
  }, { rootMargin: '-40% 0px -55% 0px' });
  secciones.forEach((s) => obs.observe(s));
}

async function iniciar() {
  const params = new URLSearchParams(location.search);
  if (params.has('demo')) {
    if (params.get('tema')) { document.documentElement.setAttribute('data-theme', params.get('tema')); }
    const { ligaDemo, desafiosDemo } = await import('./demo-data.js');
    liga = ligaDemo;
    if (params.get('modo') === 'acuerdo') liga.config.modoPartidos = 'acuerdo';
    desafios = desafiosDemo;
    activarDemo(params.get('soy') || '');
    meta = { ultimaActualizacion: ligaDemo.config.updatedAt };
    pintar();
    $$('[data-cargar-resultado]').forEach((b) => b.addEventListener('click', () => abrirEnvioResultado(liga)));
    $$('[data-inscribirme]').forEach((b) => b.addEventListener('click', () => abrirInscripcion(liga, { demo: true })));
    $$('[data-proponer-partido]').forEach((b) => b.addEventListener('click', () => abrirProponerPartido(liga)));
    $('#reintentar').addEventListener('click', () => location.reload());
    montarNavegacion();
    if (params.get('abrir') === 'enviar') abrirEnvioResultado(liga);
    if (params.get('abrir') === 'inscribir') abrirInscripcion(liga, { demo: true });
    if (params.get('abrir') === 'proponer') abrirProponerPartido(liga);
    if (params.get('abrir') === 'resultado-desafio') abrirEnvioResultado(liga, { desafio: desafios.find((d) => d.estado === 'acordado') });
    return;
  }
  if (!FIREBASE_CONFIGURADO) {
    $('#cargando').hidden = true;
    $('#error').hidden = false;
    $('#error-texto').textContent = 'La página aún no está conectada a la base de datos (falta js/firebase-config.js).';
    return;
  }
  let abiertoInicial = false;
  suscribirLiga((l, m) => {
    liga = l;
    meta = m;
    $('#error').hidden = true;
    pintar();
    if (!abiertoInicial && params.get('abrir') === 'inscribir') { abiertoInicial = true; abrirInscripcion(liga); }
  }, (e) => {
    $('#cargando').hidden = true;
    $('#error').hidden = false;
    $('#error-texto').textContent = mensajeError(e);
  });
  suscribirDesafiosActivos((lista) => { desafios = lista; pintarPorJugar(); }, (e) => toast(mensajeError(e), 'error'));
  $$('[data-cargar-resultado]').forEach((b) => b.addEventListener('click', () => {
    if (!liga || !liga.config.configurada) { toast('La liga aún no está configurada.', 'error'); return; }
    abrirEnvioResultado(liga);
  }));
  $$('[data-proponer-partido]').forEach((b) => b.addEventListener('click', () => {
    if (!liga || !liga.config.configurada) { toast('La liga aún no está configurada.', 'error'); return; }
    abrirProponerPartido(liga);
  }));
  $$('[data-inscribirme]').forEach((b) => b.addEventListener('click', () => {
    if (!liga) { toast('Espera un momento, la liga se está cargando.', 'error'); return; }
    abrirInscripcion(liga);
  }));
  $('#reintentar').addEventListener('click', () => location.reload());
  // Si este navegador ya envió propuestas o inscripciones, mostrar su estado.
  try {
    const auth = getAuthInstance();
    auth.onAuthStateChanged((u) => {
      if (u) { misEnvios.conectar(u.uid); miInscripcion.conectar(u.uid); }
      // Confirma con la base de datos quién es el jugador de este navegador (corrige el recuerdo local).
      identidad().catch(() => {});
    });
  } catch { /* sin Firebase */ }
  montarNavegacion();
}

iniciar();
