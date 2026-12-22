/* Funciones compartidas por todas las páginas */

const RAIZ = new URL('../', import.meta.url);

/** Dentro del panel, la vista previa usa el borrador en lugar de lo publicado */
function borrador() {
  try { return window.parent !== window && window.parent.__borradorPortfolio ? window.parent.__borradorPortfolio() : null; } catch { return null; }
}

export async function cargarDatos() {
  const previa = borrador();
  const leer = async (ruta) => {
    const r = await fetch(new URL(ruta, RAIZ), { cache: 'no-cache' });
    if (!r.ok) throw new Error('Could not read ' + ruta);
    return r.json();
  };
  const [perfil, piezas, legal] = previa ? [previa.perfil, previa.piezas, previa.legal]
    : await Promise.all([leer('datos/perfil.json'), leer('datos/piezas.json'), leer('datos/legal.json')]);
  // En la vista previa también se puede abrir la ficha de una pieza oculta
  const lista = (piezas.piezas || []).filter((p) => p && p.id && (previa?.oculta === p.id || p.publicada !== false));
  return { perfil, piezas: lista, legal };
}

export const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function el(etiqueta, atributos = {}, ...hijos) {
  const e = document.createElement(etiqueta);
  for (const [k, v] of Object.entries(atributos)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const h of hijos.flat()) if (h !== null && h !== undefined && h !== false) e.append(h);
  return e;
}

/** Rellena lo que se repite en todas las páginas: nombre, pie, enlaces de CV */
export function rellenarComun(perfil) {
  document.querySelectorAll('[data-nombre]').forEach((n) => { n.textContent = perfil.nombre; });
  for (const n of document.querySelectorAll('[data-texto]')) {
    const t = (perfil.secciones || {})[n.dataset.texto];
    if (t === undefined) continue;
    n.textContent = t; n.hidden = !t;
  }
  const anio = document.getElementById('anio');
  if (anio) anio.textContent = new Date().getFullYear();
  document.querySelectorAll('[data-cv]').forEach((a) => {
    if (perfil.cv) { a.href = perfil.cv; a.setAttribute('download', ''); }
    else a.remove();
  });
}

/** Menú desplegable en móvil */
export function iniciarMenu() {
  const boton = document.querySelector('.boton-menu');
  const menu = document.getElementById('menu');
  if (!boton || !menu) return;
  const cerrar = () => { menu.classList.remove('abierto'); boton.setAttribute('aria-expanded', 'false'); };
  boton.addEventListener('click', () => {
    const abierto = menu.classList.toggle('abierto');
    boton.setAttribute('aria-expanded', String(abierto));
  });
  menu.addEventListener('click', (e) => { if (e.target.closest('a')) cerrar(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') cerrar(); });
}

/** Marca en el menú la sección que se está viendo */
export function iniciarSeccionActiva() {
  const enlaces = [...document.querySelectorAll('#menu a[href^="#"]')];
  const secciones = enlaces.map((a) => document.querySelector(a.getAttribute('href'))).filter(Boolean);
  if (!secciones.length) return;
  const io = new IntersectionObserver((entradas) => {
    for (const e of entradas) {
      if (!e.isIntersecting) continue;
      enlaces.forEach((a) => a.setAttribute('aria-current', String(a.getAttribute('href') === '#' + e.target.id)));
    }
  }, { rootMargin: '-45% 0px -50% 0px' });
  secciones.forEach((s) => io.observe(s));
}

/** Los bloques con la clase .aparece entran con un fundido suave al hacer scroll */
export function iniciarApariciones() {
  const bloques = document.querySelectorAll('.aparece');
  if (!('IntersectionObserver' in window)) { bloques.forEach((b) => b.classList.add('visible')); return; }
  const io = new IntersectionObserver((entradas) => {
    for (const e of entradas) if (e.isIntersecting) { e.target.classList.add('visible'); io.unobserve(e.target); }
  }, { rootMargin: '0px 0px -8% 0px' });
  bloques.forEach((b) => io.observe(b));
}

export function imagen(src, alt, extra = {}) {
  if (!src) return el('div', { class: 'diapo-vacia', 'aria-hidden': 'true' });
  return el('img', { src, alt: alt || '', loading: 'lazy', decoding: 'async', ...extra });
}
