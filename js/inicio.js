/* Página de inicio */
import { cargarDatos, rellenarComun, iniciarMenu, iniciarSeccionActiva, iniciarApariciones, el, imagen } from './comun.js';
import { montarVisor, movimientoReducido } from './visor.js';

const enlacePieza = (p) => 'pieza.html?id=' + encodeURIComponent(p.id);
const dos = (n) => String(n).padStart(2, '0');

function carrusel(piezas) {
  const cont = document.getElementById('diapositivas');
  const puntos = document.getElementById('puntos');
  const pausa = document.getElementById('pausa');
  const num = document.getElementById('diapo-num');
  const nombre = document.getElementById('diapo-nombre');
  const etiquetas = document.getElementById('diapo-etiquetas');
  const enlace = document.getElementById('diapo-enlace');
  const lista = piezas.filter((p) => p.render);
  if (!lista.length) { document.querySelector('.barra-carrusel').hidden = true; return; }

  const diapos = lista.map((p, i) => {
    const d = el('div', { class: 'diapo', 'aria-hidden': 'true' },
      imagen(p.render, '', i === 0 ? { loading: 'eager', fetchpriority: 'high' } : {}));
    cont.append(d);
    return d;
  });
  const botones = lista.map((p, i) => {
    const b = el('button', { type: 'button', class: 'punto', 'aria-label': 'View render ' + (i + 1) + ': ' + p.nombre, onclick: () => { ir(i); reiniciar(); } }, el('span'));
    puntos.append(b);
    return b;
  });

  let actual = 0, temporizador = null;
  let enPausa = movimientoReducido();
  const ir = (i) => {
    actual = (i + lista.length) % lista.length;
    diapos.forEach((d, k) => d.classList.toggle('activa', k === actual));
    botones.forEach((b, k) => b.setAttribute('aria-current', String(k === actual)));
    const p = lista[actual];
    num.textContent = dos(actual + 1) + ' / ' + dos(lista.length);
    nombre.textContent = p.nombre;
    etiquetas.textContent = p.software || '';
    enlace.href = enlacePieza(p);
  };
  const reiniciar = () => {
    clearInterval(temporizador);
    if (!enPausa && lista.length > 1) temporizador = setInterval(() => { if (!document.hidden) ir(actual + 1); }, 4500);
  };
  const pintarPausa = () => { pausa.textContent = enPausa ? 'Play' : 'Pause'; };
  pausa.addEventListener('click', () => { enPausa = !enPausa; pintarPausa(); reiniciar(); });
  if (lista.length < 2) pausa.hidden = true;
  window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener?.('change', (e) => { enPausa = e.matches; pintarPausa(); reiniciar(); });
  ir(0); pintarPausa(); reiniciar();
}

function rejilla(piezas) {
  const r = document.getElementById('rejilla');
  document.getElementById('num-piezas').textContent = dos(piezas.length) + (piezas.length === 1 ? ' piece' : ' pieces') + ' · click to see the details';
  piezas.forEach((p, i) => {
    // Primera fila: una tarjeta ancha y una alta; después, filas de tres
    const clase = 'tarjeta aparece' + (i === 0 ? ' grande' : i === 1 ? ' alta' : '');
    r.append(el('a', { class: clase, href: enlacePieza(p) },
      el('div', { class: 'imagen' }, imagen(p.miniatura || p.render, 'Render of ' + p.nombre)),
      el('div', { class: 'pie' },
        el('h3', { text: p.nombre }),
        el('span', { class: 'mono', text: [p.software, p.poligonos].filter(Boolean).join(' · ') }))));
  });
}

function perfil(d) {
  document.getElementById('titular').textContent = d.titular;
  document.getElementById('subtitulo').textContent = d.subtitulo;
  document.title = d.nombre + ' · ' + (d.profesion || '3D Portfolio');
  document.querySelector('meta[name="description"]').content = d.subtitulo;

  const grupos = document.getElementById('grupos');
  (d.herramientas || []).forEach((g) => grupos.append(el('div', { class: 'grupo' },
    el('span', { class: 'mono', text: g.grupo }),
    el('div', { class: 'chips' }, (g.programas || []).map((x) => el('span', { class: 'chip', text: x }))))));
  const hab = document.getElementById('habilidades');
  (d.habilidades || []).forEach((h) => hab.append(el('li', { text: h })));

  const serv = document.getElementById('lista-servicios');
  (d.servicios || []).forEach((s, i) => serv.append(el('article', { class: 'servicio' },
    el('span', { class: 'mono', style: 'color: var(--acento); font-size: 13px', text: dos(i + 1) }),
    el('h3', { text: s.titulo }), el('p', { text: s.texto }))));
  const quitar = (id) => { document.getElementById(id)?.remove(); document.querySelector(`#menu a[href="#${id}"]`)?.remove(); };
  if (!(d.servicios || []).length) quitar('servicios');
  if (!(d.herramientas || []).length && !(d.habilidades || []).length) quitar('herramientas');
  if (!(d.experiencia || []).length && !(d.formacion || []).length) quitar('experiencia');

  const hito = (h, sub) => el('div', { class: 'hito' },
    el('span', { class: 'fechas', text: h.fechas }),
    el('div', {}, el('strong', { text: h.titulo }), el('p', { text: h[sub] || '' })));
  (d.experiencia || []).forEach((h) => document.getElementById('lista-experiencia').append(hito(h, 'texto')));
  (d.formacion || []).forEach((h) => document.getElementById('lista-formacion').append(hito(h, 'centro')));

  document.getElementById('sobre-mi').textContent = d.sobreMi;
  const email = document.getElementById('email');
  email.textContent = d.email; email.href = 'mailto:' + d.email;
  document.getElementById('disponible').textContent = d.disponible === false ? 'Contact' : 'Available for projects';
  const redes = document.getElementById('redes');
  (d.redes || []).filter((x) => x.url).forEach((x) => redes.append(el('a', { href: x.url, target: '_blank', rel: 'noopener', text: x.nombre })));
}

async function iniciar() {
  iniciarMenu();
  try {
    const { perfil: datosPerfil, piezas } = await cargarDatos();
    rellenarComun(datosPerfil);
    perfil(datosPerfil);
    carrusel(piezas);
    rejilla(piezas);
    const conModelo = piezas.filter((p) => p.modelo);
    const destacada = conModelo.find((p) => p.destacada) || conModelo[0];
    if (destacada) {
      document.getElementById('enlace-destacada').href = enlacePieza(destacada);
      montarVisor(document.getElementById('visor-destacado'), destacada);
    } else {
      document.getElementById('visor').remove();
      document.querySelector('#menu a[href="#visor"]')?.remove();
    }
  } catch (e) {
    console.error(e);
    document.querySelector('main').prepend(el('p', { class: 'aviso', text: 'The portfolio data could not be loaded.' }));
  }
  iniciarSeccionActiva();
  iniciarApariciones();
}
iniciar();
