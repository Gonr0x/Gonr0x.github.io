/* Panel de gestión del portfolio */
import { GitHub } from './github.js';
import { el, boton, avisar, preguntar, campo, casilla, mover, editorLista, zona, mb } from './ui.js';
import * as S from './estado.js';
import { comprimir, recortar, canalPorNombre, NOMBRES_MAPA, revisarVideo } from './imagenes.js';
import { preparar, extraerMapas, etiquetaK, analizar } from './modelos.js';
import { proteger, desproteger } from '../../js/proteccion.js';

const { E } = S;
const app = document.getElementById('app');
const AVISO_PESO = 25 * 1048576, TOPE_PESO = 75 * 1048576, TOPE_WEB = 1024 * 1048576;
let estadoWeb = '';

/* ---------- sesión ---------- */
const CLAVES = 'panel-portfolio-sesion';
const leerSesion = () => { for (const a of [sessionStorage, localStorage]) try { const s = JSON.parse(a.getItem(CLAVES)); if (s?.clave) return s; } catch { /* nada */ } return null; };
const borrarSesion = () => { sessionStorage.removeItem(CLAVES); localStorage.removeItem(CLAVES); };
function deducir() {
  const m = location.hostname.match(/^([a-z0-9-]+)\.github\.io$/i);
  if (!m) return { usuario: '', repo: '' };
  const parte = location.pathname.split('/')[1];
  return { usuario: m[1], repo: parte && parte !== 'panel' ? parte : location.hostname };
}
function direccionWeb() {
  if (/(^|\.)github\.io$/.test(location.hostname) || E.base?.dominio && !/^(localhost|127\.)/.test(location.hostname)) return new URL('../', location.href).href;
  const { usuario, repo } = E.gh || {};
  if (!usuario) return new URL('../', location.href).href;
  const casa = usuario.toLowerCase() + '.github.io';
  return `https://${casa}/` + (repo.toLowerCase() === casa ? '' : repo + '/');
}

/* ---------- 1. conexión ---------- */
function pantallaConexion(mensaje) {
  const s = leerSesion(), d = { ...deducir(), clave: '', recordar: false, ...(s ? { usuario: s.usuario, repo: s.repo } : {}) };
  const enlace = 'https://github.com/settings/personal-access-tokens/new?' + new URLSearchParams({ name: 'Panel portfolio', description: 'Panel de mi portfolio', expires_in: '365', contents: 'write' });
  const error = el('p', { class: 'error', role: 'alert', text: mensaje || '', hidden: !mensaje });
  const b = el('button', { type: 'submit', class: 'primario', text: 'Conectar' });
  const conectar = async (e) => {
    e.preventDefault();
    d.usuario = d.usuario.trim(); d.clave = d.clave.trim();
    d.repo = d.repo.trim() || d.usuario.toLowerCase() + '.github.io';
    if (!d.usuario || !d.clave) { error.textContent = 'Escribe tu usuario y la clave.'; error.hidden = false; return; }
    b.disabled = true; b.textContent = 'Comprobando…'; error.hidden = true;
    try {
      await entrar(d);
      borrarSesion();
      (d.recordar ? localStorage : sessionStorage).setItem(CLAVES, JSON.stringify({ usuario: d.usuario, repo: d.repo, clave: d.clave }));
    } catch (x) { console.error(x); E.gh = null; error.textContent = x.message; error.hidden = false; b.disabled = false; b.textContent = 'Conectar'; }
  };
  app.replaceChildren(el('main', { class: 'entrada pila' },
    el('h1', { text: 'Conecta el panel con tu web' }),
    el('form', { class: 'caja', onsubmit: conectar },
      campo({ etiqueta: 'Usuario de GitHub', obj: d, clave: 'usuario' }),
      campo({ etiqueta: 'Repositorio', obj: d, clave: 'repo', pista: 'tuusuario.github.io', nota: 'Si lo dejas vacío, se usa tuusuario.github.io.' }),
      campo({ etiqueta: 'Clave de acceso', obj: d, clave: 'clave', tipo: 'password', nota: 'Es como una contraseña. Solo se guarda en este ordenador.' }),
      casilla('Recordarla en este ordenador (no lo marques si lo comparte más gente)', false, (v) => { d.recordar = v; }),
      error, el('div', {}, b)),
    el('div', { class: 'caja' }, el('h2', { text: 'Cómo crear la clave' }),
      el('ol', { class: 'puntos' },
        el('li', {}, 'Abre ', el('a', { href: enlace, target: '_blank', rel: 'noopener', text: 'la página de claves de GitHub' }), '. El nombre y el permiso ya salen rellenos.'),
        el('li', { text: 'En “Repository access”, elige “Only select repositories” y marca solo el de tu web.' }),
        el('li', { text: 'En “Permissions”, comprueba que “Contents” esté en “Read and write”.' }),
        el('li', { text: 'Pulsa “Generate token”, copia la clave y pégala arriba. GitHub solo la enseña una vez.' }))),
    el('p', { class: 'flojo' }, '¿Solo quieres verlo? ', el('a', { href: '#', onclick: (e) => { e.preventDefault(); entrarPrueba(); }, text: 'Probar sin conectar' }), '. Podrás editar, pero no publicar.')));
}
async function entrar({ usuario, repo, clave }) {
  const gh = new GitHub({ usuario, repo, clave });
  const { vacio } = await gh.comprobar();
  if (vacio) throw new Error('El repositorio está vacío. Sube primero la web con INSTALAR.html.');
  E.gh = gh; E.prueba = false;
  const hay = await S.recuperar(usuario + '/' + repo);
  if (!hay || !S.cambios().length) { if (!hay) E.archivos.clear(); await S.descargarWeb(); await S.guardarYa(); }
  if (hay && S.cambios().length) avisar('He recuperado tu borrador sin publicar.');
  marco();
}
async function entrarPrueba() {
  try { E.gh = null; if (!await S.recuperar('')) await S.cargarPrueba(); E.prueba = true; await S.guardarYa(); marco(); } catch (e) { avisar(e.message, true); }
}

/* ---------- marco y rutas ---------- */
const MENU = [['inicio', 'Inicio'], ['piezas', 'Piezas'], ['textos', 'Perfil y textos'], ['vista', 'Vista previa'], ['historial', 'Historial']];
let zonaPrincipal, contador, limpiar = [];
function marco() {
  contador = boton('', abrirPublicar, 'primario');
  const nota = el('p', { class: 'peq flojo' });
  zonaPrincipal = el('main', {});
  app.replaceChildren(el('div', { class: 'marco' },
    el('aside', { class: 'lateral' }, el('strong', { text: 'Panel del portfolio' }),
      el('nav', { 'aria-label': 'Secciones' }, MENU.map(([id, t]) => el('a', { href: '#' + id, 'data-id': id, text: t }))),
      el('div', { class: 'fin' }, nota, contador, boton(E.prueba ? 'Conectar con GitHub' : 'Desconectar', desconectar))),
    zonaPrincipal));
  const pintar = () => {
    const n = S.cambios().length;
    contador.textContent = n ? `Publicar (${n})` : 'Publicar';
    contador.disabled = !n || E.prueba;
    nota.textContent = E.prueba ? 'Modo de prueba: no se publica nada.' : n ? 'Borrador guardado en este ordenador.' : 'Todo está publicado.';
  };
  S.alCambiar(pintar); pintar(); ruta();
}
async function desconectar() {
  const n = S.cambios().length;
  if (!E.prueba && !await preguntar({ titulo: '¿Desconectar este ordenador?', cuerpo: 'La clave se borrará de aquí. ' + (n ? 'Tu borrador se conserva en este navegador.' : ''), opciones: [['Cancelar', null], ['Desconectar', true, 'primario']] })) return;
  await S.guardarYa(); borrarSesion(); E.gh = null; pantallaConexion();
}
function ruta() {
  if (!zonaPrincipal?.isConnected) return;
  limpiar.forEach((f) => f()); limpiar = []; ocultaPrevia = '';
  const [id, sub] = decodeURIComponent(location.hash.slice(1) || 'inicio').split('/');
  const activa = id === 'pieza' ? 'piezas' : id;
  document.querySelectorAll('.lateral nav a').forEach((a) => a.dataset.id === activa ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  const f = { inicio, piezas, pieza: () => editor(sub), textos: () => textos(sub), vista, historial }[id] || inicio;
  const v = el('div', { class: 'pila' }); zonaPrincipal.replaceChildren(v);
  Promise.resolve(f.length ? f(v) : f()).then((x) => { if (x) v.replaceChildren(...[x].flat()); }).catch((e) => { console.error(e); v.replaceChildren(el('p', { class: 'error', text: e.message })); });
  scrollTo(0, 0);
}
addEventListener('hashchange', ruta);

/* ---------- 2. inicio ---------- */
function inicio() {
  const visibles = E.piezas.filter((p) => p.publicada !== false).length;
  const nuevas = E.piezas.filter((p) => !E.publicado.piezas.some((q) => q.id === p.id)).length;
  const { errores, avisos } = S.revisar();
  const lista = (l, c) => el('ul', { class: 'puntos ' + c }, l.map(([t, h]) => el('li', {}, t + ' ', el('a', { href: h, text: 'Ir' }))));
  const cifra = (n, t) => el('div', { class: 'caja', style: 'gap:2px' }, el('b', { text: n }), el('span', { class: 'flojo', text: t }));
  const copia = async () => { const b = await S.hacerCopia(); const a = el('a', { href: URL.createObjectURL(b), download: `copia-portfolio-${new Date().toLocaleDateString('sv')}.pfb` }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 20000); };
  const ultima = el('p', { class: 'flojo', text: estadoWeb || (E.prueba ? 'Conecta con GitHub para ver la última publicación.' : 'Consultando…') });
  if (E.gh && !estadoWeb) E.gh.historial().then((h) => { ultima.textContent = `Última publicación: ${fecha(h[0].commit.author.date)} · ${h[0].commit.message.split('\n')[0]}`; }).catch((e) => { ultima.textContent = e.message; });
  return [
    el('div', { class: 'fila entre' }, el('h1', { text: 'Inicio' }), el('div', { class: 'fila' }, el('a', { class: 'boton', href: direccionWeb(), target: '_blank', rel: 'noopener', text: 'Ver la web' }), boton('Nueva pieza', nuevaPieza, 'primario'))),
    ultima,
    el('div', { class: 'cifras' }, cifra(visibles, 'piezas visibles'), cifra(E.piezas.length - visibles, 'ocultas'), cifra(nuevas, 'sin publicar todavía'),
      E.gh && el('div', { class: 'caja', style: 'gap:8px' }, el('div', {}, el('b', { text: mb(E.tamWeb) }), el('span', { class: 'flojo', text: 'de 1 GB ocupados' })), el('div', { class: 'barra' }, el('i', { style: `width:${Math.min(100, E.tamWeb / TOPE_WEB * 100)}%` })))),
    el('div', { class: 'caja' }, el('h2', { text: 'Por revisar' }), errores.length ? [el('p', { text: 'Impide publicar:' }), lista(errores, 'error')] : null, avisos.length ? lista(avisos, 'aviso') : null, !errores.length && !avisos.length ? el('p', { class: 'bien', text: 'Todo en orden.' }) : null),
    el('div', { class: 'caja' }, el('h2', { text: 'Borrador' }),
      el('p', { class: 'flojo', text: 'Tus cambios sin publicar viven solo en este navegador. Descarga una copia si quieres seguir en otro ordenador.' }),
      el('div', { class: 'fila' }, boton('Descargar copia', copia),
        boton('Cargar copia', async () => {
          const i = el('input', { type: 'file', accept: '.pfb' });
          i.onchange = async () => { try { if (S.cambios().length && !await preguntar({ titulo: '¿Sustituir el borrador?', cuerpo: 'La copia reemplazará los cambios que tienes ahora.' })) return; await S.cargarCopia(i.files[0]); avisar('Copia cargada.'); ruta(); } catch (e) { avisar(e.message, true); } };
          i.click();
        }),
        boton('Descartar cambios', async () => {
          if (!await preguntar({ titulo: '¿Descartar todos los cambios?', cuerpo: 'Volverás a lo que hay publicado. No se puede deshacer.', opciones: [['Cancelar', null], ['Descartar', true, 'primario']] })) return;
          try { await S.descartar(); avisar('Cambios descartados.'); ruta(); } catch (e) { avisar(e.message, true); }
        }, 'peligro', { disabled: !S.cambios().length })))
  ];
}
const fecha = (t) => new Date(t).toLocaleString('es-ES', { dateStyle: 'long', timeStyle: 'short' });

/* ---------- 3. piezas ---------- */
const slug = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'piece';
function idLibre(nombre) {
  const usados = new Set([...E.piezas, ...E.publicado.piezas].map((p) => p.id)), b = slug(nombre);
  let id = b; for (let n = 2; usados.has(id); n++) id = b + '-' + n;
  return id;
}
async function nuevaPieza() {
  const d = { nombre: '' }, c = campo({ etiqueta: 'Nombre (en inglés)', obj: d, clave: 'nombre', nota: 'Con él se crea la dirección de la ficha, que ya no cambiará.' });
  setTimeout(() => c.querySelector('input').focus());
  const ok = await preguntar({ titulo: 'Nueva pieza', cuerpo: [c], opciones: [['Cancelar', null], ['Crear', () => d.nombre.trim() ? true : undefined, 'primario']] });
  if (!ok) return;
  const p = { id: idLibre(d.nombre), nombre: d.nombre.trim(), categoria: '', descripcion: '', software: '', motor: '', anio: String(new Date().getFullYear()), tiempo: '', poligonos: '', texturas: '', artstation: '' };
  E.piezas.unshift(p); S.tocar(); location.hash = 'pieza/' + p.id;
}
function destacar(p) { E.piezas.forEach((q) => { if (q === p) q.destacada = true; else delete q.destacada; }); }
function piezas() {
  const lista = el('ul', { class: 'lista' });
  let llevada = -1;
  const pintar = () => lista.replaceChildren(...E.piezas.map((p, i) => {
    const cambio = () => { S.tocar(); pintar(); };
    const foto = p.miniatura || p.render;
    return el('li', { class: 'pieza', draggable: 'true',
      ondragstart: (e) => { llevada = i; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', p.id); e.currentTarget.classList.add('arrastrada'); },
      ondragend: () => { llevada = -1; pintar(); },
      ondragover: (e) => { if (llevada < 0) return; e.preventDefault(); e.currentTarget.classList.add('destino'); },
      ondragleave: (e) => e.currentTarget.classList.remove('destino'),
      ondrop: (e) => { e.preventDefault(); if (llevada < 0) return; const [x] = E.piezas.splice(llevada, 1); E.piezas.splice(i, 0, x); llevada = -1; cambio(); } },
    foto ? el('img', { class: 'foto', src: S.urlDe(foto), alt: '', draggable: 'false' }) : el('div', { class: 'foto-vacia foto' }),
    el('div', {}, el('a', { href: '#pieza/' + p.id, text: p.nombre || '(sin nombre)', draggable: 'false' }), el('div', { class: 'fila', style: 'gap:6px;margin-top:4px' },
      p.categoria && el('span', { class: 'flojo peq', text: p.categoria }), p.destacada && el('span', { class: 'eti si', text: 'Destacada' }), p.publicada === false && el('span', { class: 'eti', text: 'Oculta' }), !E.publicado.piezas.some((q) => q.id === p.id) && el('span', { class: 'eti', text: 'Sin publicar' }))),
    el('div', { class: 'fila', style: 'gap:6px' }, mover(E.piezas, i, p.nombre, cambio),
      !p.destacada && p.modelo && p.publicada !== false && boton('Destacar', () => { destacar(p); cambio(); }),
      boton(p.publicada === false ? 'Mostrar' : 'Ocultar', () => { if (p.publicada === false) delete p.publicada; else { p.publicada = false; delete p.destacada; } cambio(); }),
      boton('Duplicar', () => { const q = structuredClone(p); q.id = idLibre(p.nombre + ' copy'); q.nombre = p.nombre + ' copy'; q.publicada = false; delete q.destacada; E.piezas.splice(i + 1, 0, q); cambio(); }),
      boton('Borrar', async () => { if (await preguntar({ titulo: `¿Borrar “${p.nombre}”?`, cuerpo: 'Desaparecerá de la web cuando publiques. Si solo quieres quitarla un tiempo, usa Ocultar.', opciones: [['Cancelar', null], ['Borrar', true, 'primario']] })) { E.piezas.splice(E.piezas.indexOf(p), 1); cambio(); } }, 'peligro')));
  }));
  pintar();
  return [el('div', { class: 'fila entre' }, el('h1', { text: 'Piezas' }), boton('Nueva pieza', nuevaPieza, 'primario')),
    el('p', { class: 'flojo', text: 'Arrastra para ordenar. La primera es la que más se ve, y la destacada es la que sale en el visor de la portada.' }),
    E.piezas.length ? lista : el('div', { class: 'caja' }, el('p', { text: 'Todavía no hay piezas. Crea la primera con “Nueva pieza”.' }))];
}

/* ---------- 4 y 5. editor de pieza ---------- */
function pesar(bytes, que) {
  if (bytes > TOPE_PESO) throw new Error(`${que} pesa ${mb(bytes)} y el máximo es 75 MB. Reduce texturas o polígonos, o comprímelo antes.`);
  if (bytes > AVISO_PESO) avisar(`${que} pesa ${mb(bytes)}: la carga será lenta.`);
}
async function ponerRender(p, f) {
  const { blob, ancho, alto } = await comprimir(f);
  if (Math.max(ancho, alto) < 1600) avisar(`El render mide ${ancho} × ${alto}. A pantalla completa se verá borroso; mejor 1920 px o más.`);
  p.render = await S.ponerArchivo('piezas/' + p.id, 'render', 'jpg', blob);
  if (!/miniatura-propia/.test(p.miniatura || '')) p.miniatura = await S.ponerArchivo('piezas/' + p.id, 'miniatura', 'jpg', await recortar(blob, 960, 720, { cx: 0.8 })); // la pieza suele ir a la derecha
}
async function ponerModelo(p, f, decir) {
  const ext = f.name.split('.').pop().toLowerCase();
  if (ext === 'gltf') throw new Error('Un .gltf deja las texturas fuera. En Blender, elige “glTF Binary (.glb)” al exportar.');
  if (ext !== 'glb') throw new Error(`El visor necesita GLB, no ${ext.toUpperCase()}. En Blender: Archivo → Importar tu ${ext.toUpperCase()} y luego Archivo → Exportar → glTF 2.0, formato “glTF Binary (.glb)”.`);
  decir('Revisando el modelo…');
  const { info, normal, alta } = await preparar(await f.arrayBuffer());
  pesar(normal.byteLength, alta ? 'La versión 2K' : 'El modelo'); if (alta) pesar(alta.byteLength, 'La versión en alta');
  decir('Protegiendo el modelo…');
  const dir = 'piezas/' + p.id, tipo = { type: 'application/octet-stream' };
  p.modelo = await S.ponerArchivo(dir, 'modelo', 'p3d', new Blob([proteger(normal)], tipo));
  delete p.modeloHD; delete p.resolucionHD;
  if (alta) { p.modeloHD = await S.ponerArchivo(dir, 'modelo-hd', 'p3d', new Blob([proteger(alta)], tipo)); p.resolucionHD = etiquetaK(Math.min(info.maxTextura, 4096)); }
  p.resolucion = etiquetaK(alta ? 2048 : info.maxTextura);
  p.info = { ...info, peso: normal.byteLength, pesoHD: alta?.byteLength || 0 };
}
async function ponerLigera(p, f) {
  if (!/\.glb$/i.test(f.name)) throw new Error('La versión ligera también tiene que ser GLB.');
  const b = await f.arrayBuffer(), i = await analizar(b);
  pesar(b.byteLength, 'La versión ligera');
  if (!p.modeloHD) { p.modeloHD = p.modelo; p.resolucionHD = p.resolucion; if (p.info) p.info.pesoHD = p.info.peso; }
  p.modelo = await S.ponerArchivo('piezas/' + p.id, 'modelo', 'p3d', new Blob([proteger(b)]));
  p.resolucion = etiquetaK(i.maxTextura); if (p.info) { p.info.peso = b.byteLength; p.info.avisos = []; }
}
async function encuadrar(p) {
  const src = await S.blobDe(p.render), im = await createImageBitmap(src);
  const v = { cx: 0.8, cy: 0.5, zoom: 1 }, c = el('canvas', { width: 480, height: 360, class: 'vista-img', role: 'img', 'aria-label': 'Encuadre de la miniatura' });
  const pintar = () => { const k = Math.max(480 / im.width, 360 / im.height) * v.zoom, w = 480 / k, h = 360 / k; c.getContext('2d').drawImage(im, (im.width - w) * v.cx, (im.height - h) * v.cy, w, h, 0, 0, 480, 360); };
  const barra = (t, k, min, max) => el('label', { class: 'campo' }, t, el('input', { type: 'range', min, max, step: 0.01, value: v[k], oninput: (e) => { v[k] = +e.target.value; pintar(); } }));
  pintar();
  if (!await preguntar({ titulo: 'Encuadre de la miniatura', cuerpo: [c, barra('Horizontal', 'cx', 0, 1), barra('Vertical', 'cy', 0, 1), barra('Acercar', 'zoom', 1, 3)], opciones: [['Cancelar', null], ['Usar', true, 'primario']] })) return false;
  p.miniatura = await S.ponerArchivo('piezas/' + p.id, 'miniatura-propia', 'jpg', await recortar(src, 960, 720, v));
  return true;
}
const plural = (n, uno, varios) => n + ' ' + (n === 1 ? uno : varios);
const valores = (k) => [...new Set(E.piezas.map((p) => p[k]).filter(Boolean))];

function editor(id) {
  const p = E.piezas.find((x) => x.id === id);
  if (!p) return [el('h1', { text: 'Esa pieza no existe' }), el('a', { href: '#piezas', text: 'Volver a piezas' })];
  const previa = marcoPrevia('../pieza.html?id=' + encodeURIComponent(id), p);
  const cambio = () => { S.tocar(); previa.pronto(); };
  const c = (etiqueta, clave, mas = {}) => campo({ etiqueta, obj: p, clave, alCambiar: cambio, ...mas });
  const caja = (titulo, dibujar) => { const cuerpo = el('div', { class: 'pila' }); const re = () => cuerpo.replaceChildren(...[dibujar(re)].flat(2).filter(Boolean)); re(); redibujar.push(re); return el('section', { class: 'caja' }, el('h2', { text: titulo }), cuerpo); };
  const redibujar = []; const todo = () => redibujar.forEach((f) => f());
  const foto = (ruta, alt) => el('img', { class: 'vista-img', src: S.urlDe(ruta), alt });

  const datos = el('section', { class: 'caja' }, el('h2', { text: 'Datos' }), el('p', { class: 'flojo peq', text: 'Escribe en inglés: es lo que verá el visitante.' }), el('div', { class: 'campos' },
    c('Nombre', 'nombre', { valida: (v) => v ? '' : 'Obligatorio.' }), c('Categoría', 'categoria', { sugerencias: valores('categoria'), pista: 'Hard surface' }),
    c('Descripción', 'descripcion', { tipo: 'area', ancho: true, contador: true }),
    c('Software', 'software', { sugerencias: valores('software') }), c('Motor de render', 'motor', { sugerencias: valores('motor') }), c('Año', 'anio', { sugerencias: valores('anio') }), c('Tiempo', 'tiempo', { pista: '3 weeks', sugerencias: valores('tiempo') }),
    c('Enlace en ArtStation', 'artstation', { tipo: 'url', ancho: true, pista: 'https://www.artstation.com/artwork/…', nota: 'Si lo rellenas, la ficha muestra el botón “View on ArtStation”.', valida: (v) => !v || S.esEnlace(v) ? '' : 'Pega el enlace completo, con https://' })));

  const render = caja('Render principal', (re) => [
    p.render && foto(p.render, 'Render principal'),
    zona({ texto: p.render ? 'Cambiar render' : 'Arrastra el render o pulsa para elegirlo', acepta: 'image/jpeg,image/png,image/webp', alRecibir: async (f) => { await ponerRender(p, f); cambio(); re(); } }),
    el('p', { class: 'flojo peq', text: 'Deja la pieza a la derecha: en la portada, el texto ocupa la izquierda.' }),
    p.render && el('h3', { text: 'Miniatura' }), p.render && p.miniatura && el('div', { style: 'max-width:240px' }, foto(p.miniatura, 'Miniatura')),
    p.render && el('div', { class: 'fila' }, boton('Ajustar encuadre', async () => { try { if (await encuadrar(p)) { cambio(); re(); } } catch (e) { avisar(e.message, true); } })),
    p.render && zona({ texto: 'Subir otra miniatura', acepta: 'image/jpeg,image/png,image/webp', alRecibir: async (f) => { p.miniatura = await S.ponerArchivo('piezas/' + p.id, 'miniatura-propia', 'jpg', await recortar(f, 960, 720)); cambio(); re(); } })
  ]);

  const modelo = caja('Modelo 3D', (re) => {
    const i = p.info;
    return [
      p.modelo && (i ? el('ul', { class: 'puntos' }, el('li', { text: `${i.triangulos.toLocaleString('es-ES')} triángulos · ${plural(i.materiales, 'material', 'materiales')} · ${plural(i.texturas, 'textura', 'texturas')} · ${plural(i.animaciones, 'animación', 'animaciones')}` }),
        el('li', { text: `Versión ${p.resolucion || 'normal'}: ${mb(i.peso)}` + (p.modeloHD ? ` · Versión ${p.resolucionHD}: ${mb(i.pesoHD)}` : '') })) : el('p', { text: 'Modelo subido' + (p.modeloHD ? ' en dos calidades.' : '.') })),
      p.modelo && el('p', { class: 'bien peq', text: 'Protegido. Tu GLB original no se sube.' }),
      i?.avisos?.length ? el('ul', { class: 'puntos aviso' }, i.avisos.map((t) => el('li', { text: t }))) : null,
      zona({ texto: p.modelo ? 'Cambiar modelo' : 'Arrastra el .glb o pulsa para elegirlo', acepta: '.glb,.gltf,.fbx,.obj,.blend', alRecibir: async (f, decir) => { await ponerModelo(p, f, decir); cambio(); todo(); } }),
      p.modelo && el('details', {}, el('summary', { text: 'Más opciones' }), el('div', { class: 'pila', style: 'padding-top:14px' },
        el('p', { class: 'flojo peq', text: 'Versión ligera: súbela solo si quieres preparar tú la de 2K.' }),
        zona({ texto: 'Subir versión ligera (.glb)', acepta: '.glb', alRecibir: async (f) => { await ponerLigera(p, f); cambio(); todo(); } }),
        el('div', {}, boton('Quitar modelo', () => { for (const k of ['modelo', 'modeloHD', 'resolucion', 'resolucionHD', 'info', 'destacada']) delete p[k]; cambio(); todo(); }, 'peligro')))),
      el('div', { class: 'campos' }, c('Polígonos', 'poligonos', { pista: i ? (i.triangulos >= 1000 ? (i.triangulos / 1000).toFixed(i.triangulos >= 100000 ? 0 : 1) + 'k tris' : i.triangulos + ' tris') : 'Automático', nota: 'Vacío: se calcula solo.' }), c('Texturas', 'texturas', { pista: p.resolucionHD || p.resolucion || 'Automático', nota: 'Vacío: se calcula solo.' }))
    ];
  });

  const turntable = caja('Turntable', (re) => [
    p.turntable && el('video', { class: 'vista-img', src: S.urlDe(p.turntable), controls: true, muted: true, loop: true, playsinline: true }),
    zona({ texto: p.turntable ? 'Cambiar vídeo' : 'Arrastra el vídeo (MP4 o WebM)', acepta: 'video/mp4,video/webm', alRecibir: async (f) => { const v = await revisarVideo(f); pesar(f.size, 'El vídeo'); if (v.segundos > 40) avisar('Dura ' + v.segundos + ' s. Un turntable suele funcionar mejor entre 8 y 20 s.'); p.turntable = await S.ponerArchivo('piezas/' + p.id, 'turntable', f.type === 'video/webm' ? 'webm' : 'mp4', f); cambio(); re(); } }),
    el('p', { class: 'flojo peq', text: 'Se sube tal cual y se reproduce en bucle y sin sonido. Recomendado: 1920 × 1080, H.264 y menos de 25 MB.' }),
    p.turntable && el('div', {}, boton('Quitar vídeo', () => { p.turntable = ''; cambio(); re(); }, 'peligro'))
  ]);

  const comparador = caja('Comparador', (re) => {
    const k = p.comparador;
    if (!k) return [el('p', { class: 'flojo', text: 'Dos imágenes superpuestas con un deslizador, por ejemplo high-poly y low-poly.' }), el('div', {}, boton('Añadir comparador', () => { p.comparador = { titulo: 'High-poly vs low-poly', izquierda: { etiqueta: 'High-poly' }, derecha: { etiqueta: 'Low-poly' } }; cambio(); re(); }))];
    const aviso = el('p', { class: 'aviso peq', hidden: true });
    if (k.izquierda.imagen && k.derecha.imagen) Promise.all([k.izquierda, k.derecha].map(async (l) => { const i = new Image(); i.src = S.urlDe(l.imagen); await i.decode(); return i.naturalWidth + '×' + i.naturalHeight; })).then(([a, b]) => { if (a !== b) { aviso.textContent = `Las imágenes no miden lo mismo (${a} y ${b}): no encajarán al deslizar.`; aviso.hidden = false; } }).catch(() => {});
    const lado = (l, t) => el('div', { class: 'pila', style: 'gap:10px' }, l.imagen && foto(l.imagen, t), zona({ texto: (l.imagen ? 'Cambiar ' : 'Imagen ') + t, acepta: 'image/jpeg,image/png,image/webp', alRecibir: async (f) => { l.imagen = await S.ponerArchivo('piezas/' + p.id, 'comparador', 'jpg', (await comprimir(f)).blob); cambio(); re(); } }), campo({ etiqueta: 'Etiqueta ' + t, obj: l, clave: 'etiqueta', alCambiar: cambio }));
    return [campo({ etiqueta: 'Título', obj: k, clave: 'titulo', alCambiar: cambio }), el('div', { class: 'dos' }, lado(k.izquierda, 'izquierda'), lado(k.derecha, 'derecha')), aviso, el('div', {}, boton('Quitar comparador', () => { delete p.comparador; cambio(); re(); }, 'peligro'))];
  });

  const mapas = caja('Mapas de textura', (re) => {
    const l = p.mapas ||= []; if (!l.length) delete p.mapas;
    const anadir = async (nombre, blob) => { (p.mapas ||= []).push({ nombre, imagen: await S.ponerArchivo('piezas/' + p.id + '/mapas', slug(nombre), 'jpg', blob) }); };
    return [
      l.length ? el('div', { class: 'mapas' }, l.map((m, i) => el('div', { class: 'pila', style: 'gap:8px' }, el('img', { src: S.urlDe(m.imagen), alt: m.nombre }),
        el('select', { 'aria-label': 'Canal del mapa ' + (i + 1), onchange: (e) => { m.nombre = e.target.value; cambio(); } }, [...new Set([m.nombre, ...NOMBRES_MAPA])].map((n) => el('option', { value: n, selected: n === m.nombre, text: n }))),
        el('div', { class: 'fila', style: 'gap:6px' }, mover(l, i, m.nombre, () => { cambio(); re(); }), boton('✕', () => { l.splice(i, 1); if (!l.length) delete p.mapas; cambio(); re(); }, 'icono peligro', { 'aria-label': 'Quitar ' + m.nombre }))))) : null,
      p.modelo && el('div', {}, boton('Sacarlos del modelo', async (e) => {
        const b = e.currentTarget; b.disabled = true; b.textContent = 'Extrayendo…';
        try {
          const r = await extraerMapas(desproteger(await (await S.blobDe(p.modeloHD || p.modelo)).arrayBuffer()));
          if (!r.length) throw new Error('El modelo no tiene texturas que se puedan extraer.');
          delete p.mapas; for (const m of r) await anadir(m.nombre, m.blob);
          cambio();
        } catch (x) { avisar(x.message, true); }
        re();
      })),
      zona({ texto: 'Arrastra los mapas (varios a la vez)', acepta: 'image/jpeg,image/png,image/webp', varios: true, alRecibir: async (fs) => { for (const f of fs) await anadir(canalPorNombre(f.name) || 'Base Color', await recortar(f, 512, 512)); cambio(); re(); } }),
      el('p', { class: 'flojo peq', text: 'El canal se reconoce por el nombre del archivo; corrígelo si hace falta. En la web se muestran a 512 px.' })
    ];
  });

  previa.capturas(async (blob, destino) => {
    if (destino === 'render') await ponerRender(p, blob);
    else if (destino === 'miniatura') p.miniatura = await S.ponerArchivo('piezas/' + p.id, 'miniatura-propia', 'jpg', await recortar(blob, 960, 720));
    else { p.comparador ||= { titulo: 'Wireframe vs final render', izquierda: { etiqueta: 'Wireframe' }, derecha: { etiqueta: 'Final render' } }; p.comparador[destino].imagen = await S.ponerArchivo('piezas/' + p.id, 'comparador', 'jpg', blob); }
    cambio(); todo();
  });
  return [el('a', { href: '#piezas', text: '← Piezas' }), el('div', { class: 'fila entre' }, el('h1', { text: p.nombre || 'Pieza' }),
    casilla('Visible en la web', p.publicada !== false, (v) => { if (v) delete p.publicada; else { p.publicada = false; delete p.destacada; } cambio(); })),
  el('div', { class: 'editor' }, el('div', { class: 'pila' }, datos, render, modelo, turntable, comparador, mapas), previa.nodo)];
}

/* ---------- 7. vista previa ---------- */
let ocultaPrevia = '';
window.__borradorPortfolio = () => {
  const con = (r) => S.urlDe(r, '');
  const lista = E.piezas.map((p) => { const q = structuredClone(p); for (const k of ['render', 'miniatura', 'modelo', 'modeloHD', 'turntable']) if (q[k]) q[k] = con(q[k]); for (const l of [q.comparador?.izquierda, q.comparador?.derecha, ...(q.mapas || [])]) if (l?.imagen) l.imagen = con(l.imagen); return q; });
  return { perfil: { ...structuredClone(E.perfil), cv: con(E.perfil.cv) }, piezas: { piezas: lista }, legal: E.legal, oculta: ocultaPrevia };
};
function marcoPrevia(src, pieza) {
  if (pieza) ocultaPrevia = pieza.id;
  const f = el('iframe', { src, title: 'Vista previa de la web' });
  let t, y = 0;
  const recargar = () => { clearTimeout(t); try { y = f.contentWindow.scrollY; f.contentWindow.location.reload(); } catch { f.src = src; } };
  f.addEventListener('load', () => setTimeout(() => { try { f.contentWindow.scrollTo({ top: y, behavior: 'instant' }); } catch { /* nada */ } }, 350));
  limpiar.push(() => clearTimeout(t));
  const barra = el('div', { class: 'fila' }, boton('Actualizar', recargar));
  return {
    nodo: el('div', { class: 'previa' }, barra, f), marco: f, recargar,
    pronto: () => { clearTimeout(t); t = setTimeout(recargar, 1200); },
    capturas: (usar) => barra.append(el('select', { 'aria-label': 'Usar lo que se ve en el visor como', style: 'width:auto;flex:1', onchange: async (e) => {
      const d = e.target.value; e.target.value = '';
      try {
        const v = f.contentWindow.__visor;
        if (!v?.modelo) throw new Error('Espera a que el visor cargue el modelo; baja hasta él en la vista previa.');
        await usar(await v.capturar(...(d === 'miniatura' ? [1280, 960] : [1920, 1080])), d); avisar('Captura guardada.');
      } catch (x) { avisar(x.message, true); }
    } }, [['', 'Capturar el visor como…'], ['render', 'Render principal'], ['miniatura', 'Miniatura'], ['izquierda', 'Comparador: izquierda'], ['derecha', 'Comparador: derecha']].map(([v, n]) => el('option', { value: v, text: n }))))
  };
}
function vista() {
  const p = marcoPrevia('../index.html'); p.nodo.classList.add('grande'); p.nodo.classList.remove('previa');
  const barra = p.nodo.firstChild, tam = (m) => { p.nodo.classList.toggle('movil', m); a.toggleAttribute('aria-current', !m); b.toggleAttribute('aria-current', m); };
  const a = boton('Ordenador', () => tam(false)), b = boton('Móvil', () => tam(true));
  barra.classList.add('pestanas'); barra.style.marginBottom = '14px'; barra.prepend(a, b); tam(false);
  barra.append(boton('Ir al inicio', () => { p.marco.src = '../index.html'; }));
  return [el('div', {}, el('h1', { text: 'Vista previa' }), el('p', { class: 'flojo', text: 'Es la web real con los cambios de tu borrador. Pulsa las piezas para ver sus fichas.' })), p.nodo];
}

/* ---------- 6. perfil y textos ---------- */
const SECCIONES = [['Portada', [['portadaEtiqueta', 'Texto pequeño']]], ['Trabajos', [['trabajosTitulo', 'Título']]], ['Visor 3D', [['visorEtiqueta', 'Texto pequeño'], ['visorTitulo', 'Título'], ['visorTexto', 'Introducción', 1]]], ['Herramientas', [['herramientasEtiqueta', 'Texto pequeño'], ['herramientasTitulo', 'Título'], ['herramientasTexto', 'Introducción', 1]]], ['Servicios', [['serviciosEtiqueta', 'Texto pequeño'], ['serviciosTitulo', 'Título'], ['serviciosTexto', 'Introducción', 1]]], ['Experiencia', [['experienciaEtiqueta', 'Texto pequeño'], ['experienciaTitulo', 'Título']]], ['Sobre mí', [['sobreTitulo', 'Título']]]];
function textos(cual = 'portada') {
  const d = E.perfil, t = S.tocar;
  const c = (etiqueta, clave, mas = {}, obj = d) => campo({ etiqueta, obj, clave, alCambiar: t, ...mas });
  const grupo = (titulo, ...h) => el('section', { class: 'caja' }, el('h2', { text: titulo }), h);
  const deTexto = (lista, anadir) => editorLista({ lista, nuevo: () => '', anadir, nombre: (x) => x || 'elemento', alCambiar: t, pintar: (x, i) => campo({ etiqueta: 'Texto', obj: lista, clave: i, alCambiar: t }) });
  const hitos = (lista, anadir, sub, etiqueta, area) => editorLista({ lista, nuevo: () => ({ fechas: '', titulo: '', [sub]: '' }), anadir, nombre: (x) => x.titulo || 'elemento', alCambiar: t, pintar: (x) => el('div', { class: 'campos' }, c('Fechas', 'fechas', { pista: '2022 — 2024' }, x), c(area ? 'Puesto y empresa' : 'Título', 'titulo', {}, x), c(etiqueta, sub, area ? { tipo: 'area', ancho: true } : {}, x)) });
  const P = {
    portada: ['Portada', () => grupo('Portada', el('div', { class: 'campos' }, c('Nombre', 'nombre', { valida: (v) => v ? '' : 'Obligatorio.' }), c('Profesión', 'profesion', { nota: 'Sale en la pestaña del navegador.' }), c('Titular', 'titular', { ancho: true }), c('Subtítulo', 'subtitulo', { ancho: true, nota: 'También es la descripción que enseña Google.' })))],
    contacto: ['Sobre mí y contacto', () => [
      grupo('Sobre mí', c('Presentación', 'sobreMi', { tipo: 'area', contador: true })),
      grupo('Contacto', c('Email', 'email', { tipo: 'email', valida: (v) => S.esEmail(v) ? '' : 'Escribe un email válido.' }), casilla('Mostrar “Available for projects”', d.disponible !== false, (v) => { d.disponible = v; t(); })),
      grupo('Redes', editorLista({ lista: d.redes, nuevo: () => ({ nombre: '', url: '' }), anadir: 'Añadir red', nombre: (x) => x.nombre || 'red', alCambiar: t, pintar: (x) => el('div', { class: 'campos' }, c('Nombre', 'nombre', {}, x), c('Enlace', 'url', { tipo: 'url', valida: (v) => !v || S.esEnlace(v) ? '' : 'Pega el enlace completo, con https://' }, x)) })),
      cajaCv()]],
    herramientas: ['Herramientas', () => [
      grupo('Software', editorLista({ lista: d.herramientas, nuevo: () => ({ grupo: '', programas: [] }), anadir: 'Añadir grupo', nombre: (x) => x.grupo || 'grupo', alCambiar: t, pintar: (x) => { const o = { p: x.programas.join(', ') }; return el('div', { class: 'campos' }, c('Grupo', 'grupo', {}, x), campo({ etiqueta: 'Programas, separados por comas', obj: o, clave: 'p', alCambiar: (v) => { x.programas = v.split(',').map((s) => s.trim()).filter(Boolean); t(); } })); } })),
      grupo('Habilidades', deTexto(d.habilidades, 'Añadir habilidad'))]],
    servicios: ['Servicios', () => grupo('Servicios', el('p', { class: 'flojo', text: 'Si dejas la lista vacía, la sección desaparece de la web.' }), editorLista({ lista: d.servicios, nuevo: () => ({ titulo: '', texto: '' }), anadir: 'Añadir servicio', nombre: (x) => x.titulo || 'servicio', alCambiar: t, pintar: (x) => el('div', { class: 'pila' }, c('Título', 'titulo', {}, x), c('Texto', 'texto', { tipo: 'area' }, x)) }))],
    experiencia: ['Experiencia y formación', () => [grupo('Experiencia', hitos(d.experiencia, 'Añadir experiencia', 'texto', 'Descripción', true)), grupo('Formación', hitos(d.formacion, 'Añadir formación', 'centro', 'Centro'))]],
    titulos: ['Títulos de sección', () => [el('p', { class: 'flojo', text: 'Un texto vacío no se muestra.' }), SECCIONES.map(([n, l]) => grupo(n, el('div', { class: 'campos' }, l.map(([k, e, area]) => c(e, k, area ? { tipo: 'area', ancho: true } : {}, d.secciones)))))]],
    legal: ['Aviso legal', () => grupo('Aviso legal', el('p', { class: 'aviso peq', text: 'Todo lo que escribas aquí será público, incluidos el NIF y el domicilio. Si tienes dudas sobre qué debes publicar, consúltalo con un profesional.' }), el('div', { class: 'campos' }, c('Titular', 'titular', {}, E.legal), c('NIF', 'nif', {}, E.legal), c('Domicilio', 'domicilio', {}, E.legal), c('Correo', 'correo', {}, E.legal), c('Última actualización', 'fecha', { pista: 'December 2026' }, E.legal)))]
  };
  if (!P[cual]) cual = 'portada';
  return [el('div', {}, el('h1', { text: 'Perfil y textos' }), el('p', { class: 'flojo', text: 'Escribe en inglés: es lo que verá el visitante.' })),
    el('nav', { class: 'pestanas', 'aria-label': 'Textos' }, Object.entries(P).map(([k, [n]]) => el('a', { class: 'boton', href: '#textos/' + k, 'aria-current': k === cual && 'page', text: n }))),
    ...[P[cual][1]()].flat(3)];
}
function cajaCv() {
  const cuerpo = el('div', { class: 'pila' });
  const pintar = () => cuerpo.replaceChildren(...[
    E.perfil.cv ? el('div', { class: 'fila' }, el('a', { href: S.urlDe(E.perfil.cv), target: '_blank', rel: 'noopener', text: 'Ver el CV actual' }), boton('Quitar', () => { E.perfil.cv = ''; S.tocar(); pintar(); }, 'peligro')) : el('p', { class: 'flojo', text: 'Sin CV, sus botones no aparecen en la web.' }),
    zona({ texto: E.perfil.cv ? 'Cambiar CV' : 'Arrastra tu CV en PDF', acepta: 'application/pdf', alRecibir: async (f) => { if (await f.slice(0, 5).text() !== '%PDF-') throw new Error('El CV tiene que ser un PDF.'); pesar(f.size, 'El CV'); E.perfil.cv = await S.ponerArchivo('archivos', 'cv', 'pdf', f); S.tocar(); pintar(); } })
  ]);
  pintar();
  return el('section', { class: 'caja' }, el('h2', { text: 'CV' }), cuerpo);
}

/* ---------- 8. publicación ---------- */
let publicando = false;
async function abrirPublicar() {
  if (publicando || E.prueba) return;
  const { errores, avisos } = S.revisar();
  const ir = (l) => el('ul', { class: 'puntos' }, l.map(([t, h]) => el('li', {}, t + ' ', el('a', { href: h, onclick: (e) => e.target.closest('dialog').close(), text: 'Ir' }))));
  if (errores.length) { await preguntar({ titulo: 'Antes de publicar', cuerpo: [el('p', { text: 'Corrige esto primero:' }), ir(errores)], opciones: [['Cerrar', null]] }); return; }
  const ok = await preguntar({ titulo: '¿Publicar estos cambios?', cuerpo: [el('ul', { class: 'puntos' }, S.cambios().map(([a, b]) => el('li', {}, el('b', { text: a + ' ' }), b))), avisos.length ? el('div', { class: 'aviso' }, el('p', { text: 'Puedes publicar, pero ten en cuenta:' }), ir(avisos)) : ''], opciones: [['Cancelar', null], ['Publicar', true, 'primario']] });
  if (ok) await publicarAhora();
}
async function publicarAhora() {
  publicando = true;
  const texto = el('p', { text: 'Conectando con GitHub…', role: 'status' }), i = el('i', { style: 'width:0' });
  const d = el('dialog', { 'aria-label': 'Publicando' }, el('div', { class: 'pila' }, el('h2', { text: 'Publicando' }), texto, el('div', { class: 'barra' }, i), el('p', { class: 'flojo peq', text: 'No cierres esta pestaña. La web no cambia hasta que termine todo.' })));
  d.addEventListener('cancel', (e) => e.preventDefault()); document.body.append(d); d.showModal();
  let error, id;
  try {
    const { est, conflicto } = await S.hayConflicto();
    if (conflicto) {
      d.close();
      const r = await preguntar({ titulo: 'La web ha cambiado desde otro sitio', cuerpo: 'Alguien (quizá tú, desde otro ordenador) ha publicado después de que empezaras este borrador. ¿Qué versión conservas?', opciones: [['Cancelar', null], ['La de la web', 'web'], ['Mi borrador', 'mio', 'primario']] });
      if (r === 'web') { await S.descartar(); ruta(); avisar('Se ha cargado la versión de la web.'); }
      if (r !== 'mio') return;
      d.showModal();
    }
    id = await S.publicar(est, {
      alProgreso: ({ parte, archivo, n, de }) => { i.style.width = parte * 100 + '%'; texto.textContent = archivo ? `Subiendo archivo ${n} de ${de}…` : 'Guardando la nueva versión…'; },
      alEsperar: (s) => { texto.textContent = `GitHub pide esperar ${s} segundos. Sigo solo.`; }
    });
  } catch (e) { console.error(e); error = e; } finally { publicando = false; d.close(); d.remove(); }
  if (error) {
    if (error.tipo === 'clave') { await S.guardarYa(); borrarSesion(); pantallaConexion(error.message + ' Tu borrador está a salvo.'); return; }
    if (await preguntar({ titulo: 'No se ha publicado', cuerpo: [error.message, 'La web sigue como estaba y tu borrador está a salvo.'], opciones: [['Cerrar', null], ['Reintentar', true, 'primario']] })) return publicarAhora();
    return;
  }
  ruta(); vigilar(id);
}
async function vigilar(id) {
  estadoWeb = 'Publicado. GitHub está actualizando la web; suele tardar uno o dos minutos, y como mucho unos diez.';
  avisar('Publicado. Te aviso cuando se vea en la web.');
  if (location.hash.startsWith('#inicio') || !location.hash) ruta();
  const ok = await S.esperarWeb(id, direccionWeb());
  estadoWeb = ok ? '' : 'Los cambios están guardados en GitHub, pero la web aún no los muestra. Mira la pestaña “Actions” del repositorio, y en Settings → Pages comprueba que esté activada.';
  avisar(ok ? 'La web ya está actualizada.' : estadoWeb, !ok);
  if (location.hash.startsWith('#inicio') || !location.hash) ruta();
}
async function historial() {
  if (!E.gh) return [el('h1', { text: 'Historial' }), el('p', { class: 'flojo', text: 'Conecta con GitHub para ver las publicaciones.' })];
  const h = await E.gh.historial();
  return [el('h1', { text: 'Historial' }), el('p', { class: 'flojo', text: 'Restaurar recupera las piezas y los textos de esa fecha como una publicación nueva. No se pierde nada de lo posterior.' }),
    el('ul', { class: 'lista' }, h.map((c, i) => el('li', { class: 'elemento' },
      el('div', {}, el('b', { text: c.commit.message.split('\n')[0] }), el('p', { class: 'flojo peq', text: fecha(c.commit.author.date) }),
        c.commit.message.includes('\n- ') && el('ul', { class: 'puntos peq flojo' }, c.commit.message.split('\n').filter((l) => l.startsWith('- ')).map((l) => el('li', { text: l.slice(2) })))),
      i ? boton('Restaurar', async () => {
        const f = fecha(c.commit.author.date);
        if (!await preguntar({ titulo: '¿Restaurar esta versión?', cuerpo: [`La web volverá a estar como el ${f}.`, S.cambios().length ? 'Los cambios que tienes sin publicar se perderán.' : ''], opciones: [['Cancelar', null], ['Restaurar', true, 'primario']] })) return;
        try { avisar('Restaurando…'); const id = await S.restaurar(c.sha, f); location.hash = 'inicio'; ruta(); vigilar(id); } catch (e) { avisar(e.message, true); }
      }) : el('span', { class: 'eti si', text: 'Actual' }))))];
}

/* ---------- arranque ---------- */
S.siFallaGuardar((e) => avisar(e.message, true));
addEventListener('beforeunload', (e) => { if (publicando || S.sinGuardar()) e.preventDefault(); });
addEventListener('dragover', (e) => { if ([...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
addEventListener('drop', (e) => e.preventDefault()); // soltar un archivo fuera de sitio no debe sacarte del panel

async function arrancar() {
  const s = leerSesion();
  if (!s) return pantallaConexion();
  try { await entrar(s); } catch (e) { console.error(e); E.gh = null; if (e.tipo === 'clave') borrarSesion(); pantallaConexion(e.message); }
}
if (window.top !== window) app.textContent = 'El panel no se puede abrir dentro de otra página.';
else if (navigator.locks) navigator.locks.request('panel-portfolio', { ifAvailable: true }, (l) => {
  if (!l) { app.replaceChildren(el('main', { class: 'entrada pila' }, el('h1', { text: 'El panel ya está abierto' }), el('p', { text: 'Usa la otra pestaña, o ciérrala y recarga esta. Así no se pisan los borradores.' }), boton('Recargar', () => location.reload(), 'primario'))); return; }
  arrancar(); return new Promise(() => {});
});
else arrancar();
