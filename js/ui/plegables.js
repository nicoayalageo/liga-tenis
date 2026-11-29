// Secciones plegables de la página pública: cada título lleva una flecha que abre o cierra su
// contenido, y un botón general compacta o despliega todo. El estado se recuerda por navegador.

import { leerLocal, guardarLocal } from '../util.js';

const CLAVE = 'secciones';
// Primera visita: solo lo esencial abierto; el resto queda a un toque.
const ABIERTAS_AL_INICIO = ['tabla-sec', 'por-jugar'];

let secciones = [];
let estado = {};
let botonTodo = null;

function estaAbierta(id) {
  return id in estado ? !!estado[id] : ABIERTAS_AL_INICIO.includes(id);
}

function aplicar(seccion) {
  const abierta = estaAbierta(seccion.id);
  seccion.classList.toggle('plegada', !abierta);
  const boton = seccion.querySelector('.plegar');
  boton.setAttribute('aria-expanded', String(abierta));
  boton.title = abierta ? 'Ocultar' : 'Mostrar';
}

function actualizarBotonTodo() {
  if (!botonTodo) return;
  const visibles = secciones.filter((s) => !s.hidden);
  const hayAbiertas = visibles.some((s) => estaAbierta(s.id));
  botonTodo.textContent = hayAbiertas ? 'Compactar todo' : 'Desplegar todo';
  botonTodo.dataset.accion = hayAbiertas ? 'cerrar' : 'abrir';
}

function fijar(seccion, abierta) {
  estado[seccion.id] = abierta;
  aplicar(seccion);
}

function guardar() {
  guardarLocal(CLAVE, estado);
  actualizarBotonTodo();
}

export function abrirSeccion(id) {
  const seccion = secciones.find((s) => s.id === id);
  if (!seccion || estaAbierta(id)) return;
  fijar(seccion, true);
  guardar();
}

export function montarPlegables(contenedor) {
  estado = leerLocal(CLAVE, {}) || {};
  secciones = [...contenedor.querySelectorAll(':scope > section[id]')];

  secciones = secciones.filter((s) => s.querySelector('.seccion__cabecera h2'));
  secciones.forEach((seccion) => {
    const titulo = seccion.querySelector('.seccion__cabecera h2');
    if (!titulo || titulo.querySelector('.plegar')) return;
    const boton = document.createElement('button');
    boton.type = 'button';
    boton.className = 'plegar';
    while (titulo.firstChild) boton.appendChild(titulo.firstChild);
    const flecha = document.createElement('span');
    flecha.className = 'plegar__flecha';
    flecha.setAttribute('aria-hidden', 'true');
    boton.appendChild(flecha);
    titulo.appendChild(boton);
    boton.addEventListener('click', () => {
      fijar(seccion, !estaAbierta(seccion.id));
      guardar();
    });
    aplicar(seccion);
  });

  botonTodo = document.createElement('button');
  botonTodo.type = 'button';
  botonTodo.className = 'btn btn--sm btn--sec';
  botonTodo.addEventListener('click', () => {
    const abrir = botonTodo.dataset.accion === 'abrir';
    secciones.forEach((s) => fijar(s, abrir));
    guardar();
  });
  const barra = document.createElement('div');
  barra.className = 'plegar-todo';
  barra.appendChild(botonTodo);
  contenedor.prepend(barra);
  actualizarBotonTodo();

  // Las secciones aparecen y desaparecen según la configuración de la liga.
  const obs = new MutationObserver(actualizarBotonTodo);
  secciones.forEach((s) => obs.observe(s, { attributes: true, attributeFilter: ['hidden'] }));

  // Llegar a una sección por el menú o por un enlace (#por-jugar) la abre.
  const abrirPorHash = () => abrirSeccion(decodeURIComponent(location.hash.slice(1)));
  document.addEventListener('click', (e) => {
    const enlace = e.target.closest && e.target.closest('a[href^="#"]');
    if (enlace) abrirSeccion(enlace.getAttribute('href').slice(1));
  });
  window.addEventListener('hashchange', abrirPorHash);
  abrirPorHash();
}
