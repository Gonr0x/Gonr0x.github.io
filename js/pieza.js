/* Página de detalle de una pieza: pieza.html?id=identificador */
import { cargarDatos, rellenarComun, iniciarMenu, el } from './comun.js';
import { montarVisor, formatoTris, movimientoReducido } from './visor.js';

const $ = (id) => document.getElementById(id);

function ficha(p, auto = {}) {
  const dl = $('ficha');
  dl.innerHTML = '';
  const campos = [
    ['Polygons', p.poligonos || (auto.triangulos ? formatoTris(auto.triangulos) : '')],
    ['Textures', p.texturas || p.resolucionHD || p.resolucion || (auto.texturaMax ? Math.round(auto.texturaMax / 1024) + 'K' : '')],
    ['Year', p.anio],
    ['Software', p.software],
    ['Render', p.motor],
    ['Time', p.tiempo]
  ];
  for (const [k, v] of campos) if (v) dl.append(el('div', {}, el('dt', { text: k }), el('dd', { text: v })));
}

function comparador(c) {
  if (!c || !c.izquierda || !c.derecha) return;
  $('bloque-comparador').hidden = false;
  if (c.titulo) $('comparador-titulo').textContent = c.titulo;
  $('comp-izq').src = c.izquierda.imagen; $('comp-izq').alt = c.izquierda.etiqueta || '';
  $('comp-der').src = c.derecha.imagen; $('comp-der').alt = c.derecha.etiqueta || '';
  $('comp-eti-izq').textContent = c.izquierda.etiqueta || '';
  $('comp-eti-der').textContent = c.derecha.etiqueta || '';
  const caja = $('comparador'), rango = $('comp-rango');
  const encima = $('comp-izq'), linea = caja.querySelector('.linea'), tirador = caja.querySelector('.tirador');
  const poner = (pct) => {
    pct = Math.max(0, Math.min(100, pct));
    encima.style.clipPath = `inset(0 ${100 - pct}% 0 0)`;
    linea.style.left = tirador.style.left = pct + '%';
    rango.value = pct;
  };
  rango.addEventListener('input', () => poner(Number(rango.value)));
  let arrastrando = false;
  const mover = (e) => { const r = caja.getBoundingClientRect(); poner(((e.clientX - r.left) / r.width) * 100); };
  caja.addEventListener('pointerdown', (e) => { arrastrando = true; caja.setPointerCapture(e.pointerId); mover(e); });
  caja.addEventListener('pointermove', (e) => { if (arrastrando) mover(e); });
  caja.addEventListener('pointerup', () => { arrastrando = false; });
  caja.addEventListener('pointercancel', () => { arrastrando = false; });
  poner(50);
}

function mapas(lista) {
  if (!lista || !lista.length) return;
  $('bloque-mapas').hidden = false;
  const c = $('mapas');
  for (const m of lista) c.append(el('figure', {},
    el('img', { src: m.imagen, alt: m.nombre + ' map', loading: 'lazy', decoding: 'async' }),
    el('figcaption', { text: m.nombre })));
}

function turntable(p) {
  if (!p.turntable) return;
  $('bloque-turntable').hidden = false;
  const v = $('turntable');
  v.muted = true; v.src = p.turntable;
  if (p.render) v.poster = p.render;
  if (movimientoReducido()) return;
  // Se reproduce solo mientras está en pantalla, salvo que el visitante lo pare
  let parado = false, automatico = false;
  v.addEventListener('pause', () => { if (!automatico) parado = true; automatico = false; });
  v.addEventListener('play', () => { parado = false; });
  new IntersectionObserver(([e]) => {
    if (e.isIntersecting) { if (!parado) v.play().catch(() => {}); }
    else if (!v.paused) { automatico = true; v.pause(); }
  }, { threshold: 0.25 }).observe(v);
}

async function iniciar() {
  iniciarMenu();
  const id = new URLSearchParams(location.search).get('id');
  try {
    const { perfil, piezas } = await cargarDatos();
    rellenarComun(perfil);
    const i = piezas.findIndex((p) => p.id === id);
    if (i < 0) {
      $('pieza').innerHTML = '<div class="contenedor aviso"><h1>Piece not found</h1><p><a href="index.html#trabajos">Back to work</a></p></div>';
      $('nav-piezas').remove();
      return;
    }
    const p = piezas[i];
    document.title = p.nombre + ' · ' + perfil.nombre;
    if (p.descripcion) document.querySelector('meta[name="description"]').content = p.descripcion;
    $('pieza-eti').textContent = 'Piece ' + String(i + 1).padStart(2, '0') + (p.categoria ? ' · ' + p.categoria : '');
    $('pieza-nombre').textContent = p.nombre;
    $('pieza-descripcion').textContent = p.descripcion || '';
    ficha(p);
    if (p.render) $('pieza-render').append(el('img', { class: 'render-principal', src: p.render, alt: 'Render of ' + p.nombre, fetchpriority: 'high' }));
    if (/^https?:\/\//i.test(p.artstation || '')) { $('pieza-artstation').href = p.artstation; $('pieza-artstation').hidden = false; }
    turntable(p);
    if (!p.modelo) $('bloque-visor').remove();
    else montarVisor($('pieza-visor'), p, { grande: true, cabecera: '3D viewer · drag to rotate', alCargar: (est) => ficha(p, est) });
    comparador(p.comparador);
    mapas(p.mapas);

    if (piezas.length > 1) {
      const ant = piezas[(i - 1 + piezas.length) % piezas.length];
      const sig = piezas[(i + 1) % piezas.length];
      $('anterior').href = 'pieza.html?id=' + encodeURIComponent(ant.id); $('anterior').querySelector('strong').textContent = ant.nombre;
      $('siguiente').href = 'pieza.html?id=' + encodeURIComponent(sig.id); $('siguiente').querySelector('strong').textContent = sig.nombre;
    } else {
      $('nav-piezas').remove();
    }
  } catch (e) {
    console.error(e);
    $('pieza-nombre').textContent = 'The data could not be loaded';
  }
}
iniciar();
