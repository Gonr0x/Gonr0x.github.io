/* Contenido del borrador, comparación con lo publicado y publicación */
import * as bd from './almacen.js';

export const E = { gh: null, prueba: false, perfil: null, piezas: [], legal: null, publicado: null, base: null, archivos: new Map(), recientes: new Map(), tamWeb: 0 };
const oyentes = new Set();
export const alCambiar = (f) => { oyentes.add(f); return () => oyentes.delete(f); };

const copia = (x) => structuredClone(x);
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export const azar = () => [...crypto.getRandomValues(new Uint8Array(4))].map((b) => b.toString(16).padStart(2, '0')).join('');

/* ---------- archivos ---------- */
const urls = new Map();
export function urlDe(ruta, raiz = '../') {
  if (!ruta) return '';
  const b = E.archivos.get(ruta) || E.recientes.get(ruta);
  if (!b) return raiz + ruta;
  if (!urls.has(ruta)) urls.set(ruta, URL.createObjectURL(b));
  return urls.get(ruta);
}
export async function blobDe(ruta) {
  const b = E.archivos.get(ruta) || E.recientes.get(ruta);
  if (b) return b;
  const r = await fetch('../' + ruta).catch(() => null);
  if (r?.ok) return r.blob();
  const sha = E.base?.archivos?.[ruta];
  if (E.gh && sha) return E.gh.archivo(sha);
  throw new Error('No se encuentra el archivo ' + ruta + '.');
}
export async function ponerArchivo(carpeta, nombre, ext, blob) {
  const ruta = `${carpeta}/${nombre}-${azar()}.${ext}`;
  await bd.guardarArchivo(ruta, blob);
  E.archivos.set(ruta, blob);
  return ruta;
}
export function rutasDe(p) {
  return [p.render, p.miniatura, p.modelo, p.modeloHD, p.turntable, p.comparador?.izquierda?.imagen, p.comparador?.derecha?.imagen, ...(p.mapas || []).map((m) => m.imagen)].filter(Boolean);
}
const referencias = (d) => new Set([...d.piezas.flatMap(rutasDe), d.perfil.cv].filter(Boolean));

/* ---------- guardado ---------- */
let temporizador, pendiente = false;
export const sinGuardar = () => pendiente;
export async function guardarYa() {
  clearTimeout(temporizador);
  if (!E.perfil) return;
  await bd.guardar('borrador', copia({ perfil: E.perfil, piezas: E.piezas, legal: E.legal, publicado: E.publicado, base: E.base, tamWeb: E.tamWeb, prueba: E.prueba, repo: E.gh ? E.gh.usuario + '/' + E.gh.repo : '' }));
  pendiente = false;
}
export function tocar() {
  pendiente = true;
  clearTimeout(temporizador);
  temporizador = setTimeout(() => guardarYa().catch((e) => fallo?.(e)), 350);
  oyentes.forEach((f) => f());
}
let fallo;
export const siFallaGuardar = (f) => { fallo = f; };

/* ---------- carga ---------- */
function completar(perfil, legal) {
  for (const k of ['redes', 'herramientas', 'habilidades', 'servicios', 'experiencia', 'formacion']) if (!Array.isArray(perfil[k])) perfil[k] = [];
  perfil.secciones ||= {};
  delete perfil._ayuda;
  return { perfil, legal };
}
function poner({ perfil, piezas, legal }) {
  completar(perfil, legal);
  Object.assign(E, { perfil, piezas, legal, publicado: copia({ perfil, piezas, legal }) });
}
export async function descargarWeb() {
  const est = await E.gh.estado();
  const f = (r) => est.archivos.get(r);
  if (!f('datos/perfil.json') || !f('datos/piezas.json') || !f('datos/legal.json')) throw Object.assign(new Error('Ese repositorio no contiene esta versión de la web. Súbela primero con INSTALAR.html.'), { tipo: 'sinweb' });
  const [perfil, piezas, legal] = (await Promise.all(['perfil', 'piezas', 'legal'].map((n) => E.gh.texto(f(`datos/${n}.json`).sha)))).map((t) => JSON.parse(t));
  poner({ perfil, piezas: piezas.piezas || [], legal });
  fijarBase(est);
}
function fijarBase(est) {
  E.tamWeb = [...est.archivos.values()].reduce((s, a) => s + a.size, 0);
  E.base = {
    commit: est.commit, dominio: est.archivos.get('CNAME')?.sha || '',
    datos: ['perfil', 'piezas', 'legal'].map((n) => est.archivos.get(`datos/${n}.json`)?.sha).join(),
    archivos: Object.fromEntries([...est.archivos].filter(([r]) => /^(piezas|archivos)\//.test(r)).map(([r, a]) => [r, a.sha]))
  };
}
export async function cargarPrueba() {
  const leer = async (n) => { const r = await fetch(`../datos/${n}.json`, { cache: 'no-store' }); if (!r.ok) throw new Error('No se encuentran los datos de la web.'); return r.json(); };
  const [perfil, piezas, legal] = await Promise.all(['perfil', 'piezas', 'legal'].map(leer));
  E.prueba = true; E.base = null;
  poner({ perfil, piezas: piezas.piezas || [], legal });
}
/** Recupera el borrador guardado si es de este mismo repositorio */
export async function recuperar(repo) {
  const g = await bd.leer('borrador');
  if (!g?.perfil || (g.repo || '') !== repo) return false;
  Object.assign(E, { perfil: g.perfil, piezas: g.piezas, legal: g.legal, publicado: g.publicado, base: g.base, tamWeb: g.tamWeb || 0, prueba: !!g.prueba });
  E.archivos.clear(); E.recientes.clear();
  const usados = referencias(E);
  for (const [r, b] of await bd.archivos()) {
    if (r.startsWith('pub:')) E.recientes.set(r.slice(4), b);
    else if (usados.has(r)) E.archivos.set(r, b);
    else await bd.quitarArchivo(r);
  }
  return true;
}
export async function descartar() {
  for (const r of E.archivos.keys()) await bd.quitarArchivo(r);
  E.archivos.clear();
  if (E.gh) await descargarWeb(); else await cargarPrueba();
  await guardarYa(); oyentes.forEach((f) => f());
}
export async function cargarCopia(f) {
  const { estado, mapa } = await bd.leerCopia(f);
  for (const [r, b] of mapa) { await bd.guardarArchivo(r, b); E.archivos.set(r, b); }
  E.perfil = estado.perfil; E.piezas = estado.piezas; E.legal = estado.legal || E.legal;
  completar(E.perfil, E.legal); tocar();
}
export const hacerCopia = () => bd.crearCopia({ perfil: E.perfil, piezas: E.piezas, legal: E.legal }, new Map([...E.archivos].filter(([r]) => referencias(E).has(r))));

/* ---------- comparación ---------- */
export const PARTES = {
  nombre: 'Portada', profesion: 'Portada', titular: 'Portada', subtitulo: 'Portada', sobreMi: 'Sobre mí y contacto', email: 'Sobre mí y contacto', redes: 'Sobre mí y contacto', disponible: 'Sobre mí y contacto', cv: 'CV',
  herramientas: 'Herramientas', habilidades: 'Herramientas', servicios: 'Servicios', experiencia: 'Experiencia y formación', formacion: 'Experiencia y formación', secciones: 'Títulos de sección'
};
export function cambios() {
  if (!E.publicado) return [];
  const antes = new Map(E.publicado.piezas.map((p) => [p.id, p])), res = [];
  for (const p of E.piezas) {
    const a = antes.get(p.id);
    if (!a) res.push(['Añadir', 'la pieza “' + p.nombre + '”']);
    else if (!igual(a, p)) res.push(['Cambiar', 'la pieza “' + p.nombre + '”']);
  }
  const ahora = new Set(E.piezas.map((p) => p.id));
  for (const p of E.publicado.piezas) if (!ahora.has(p.id)) res.push(['Borrar', 'la pieza “' + p.nombre + '”']);
  const orden = (l, s) => l.map((p) => p.id).filter((x) => s.has(x));
  if (!igual(orden(E.publicado.piezas, ahora), orden(E.piezas, antes))) res.push(['Cambiar', 'el orden de las piezas']);
  const partes = new Set();
  for (const k of new Set([...Object.keys(E.perfil), ...Object.keys(E.publicado.perfil)])) if (!igual(E.perfil[k], E.publicado.perfil[k])) partes.add(PARTES[k] || 'Perfil');
  partes.forEach((x) => res.push(['Cambiar', x === 'CV' ? 'el CV' : 'los textos de “' + x + '”']));
  if (!igual(E.legal, E.publicado.legal)) res.push(['Cambiar', 'el aviso legal']);
  return res;
}

/* ---------- revisión ---------- */
export const esEmail = (t) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t);
export const esEnlace = (t) => { try { return /^https?:$/.test(new URL(t).protocol); } catch { return false; } };
export function revisar() {
  const errores = [], avisos = [];
  if (!E.perfil.nombre?.trim()) errores.push(['Falta tu nombre.', '#textos/portada']);
  if (!esEmail(E.perfil.email?.trim() || '')) errores.push(['El email de contacto no es válido.', '#textos/contacto']);
  for (const r of E.perfil.redes) if (r.url && !esEnlace(r.url)) errores.push([`El enlace de ${r.nombre || 'una red'} no es válido.`, '#textos/contacto']);
  for (const p of E.piezas) {
    const en = '#pieza/' + p.id;
    if (!p.nombre?.trim()) errores.push(['Hay una pieza sin nombre.', en]);
    if (p.artstation && !esEnlace(p.artstation)) errores.push([`“${p.nombre}”: el enlace de ArtStation no es válido.`, en]);
    const c = p.comparador;
    if (c && !!c.izquierda?.imagen !== !!c.derecha?.imagen) errores.push([`“${p.nombre}”: al comparador le falta una imagen.`, en]);
    if (p.publicada === false) continue;
    if (!p.render) errores.push([`“${p.nombre}”: falta el render principal. Súbelo u oculta la pieza.`, en]);
    if (!p.modelo) avisos.push([`“${p.nombre}” no tiene modelo 3D.`, en]);
    if (/^Demo piece|Demo piece:/.test(p.descripcion || '')) avisos.push([`“${p.nombre}” es una pieza de demostración.`, en]);
  }
  if (!E.piezas.some((p) => p.publicada !== false)) avisos.push(['No hay ninguna pieza visible.', '#piezas']);
  const huecos = (x) => typeof x === 'string' ? /\[[^\]]+\]/.test(x) : x && typeof x === 'object' ? Object.values(x).some(huecos) : false;
  if (huecos(E.perfil)) avisos.push(['Quedan textos entre corchetes por rellenar.', '#textos/portada']);
  if (Object.values(E.legal).some((v) => /^\[/.test(v || ''))) avisos.push(['El aviso legal está sin rellenar.', '#textos/legal']);
  if (!E.perfil.cv) avisos.push(['No has subido tu CV: sus botones no aparecen en la web.', '#textos/contacto']);
  return { errores, avisos };
}

/* ---------- publicación ---------- */
const json = (x) => JSON.stringify(x, null, 2) + '\n';
const subidos = new Map();
export async function hayConflicto() {
  const est = await E.gh.estado();
  const datos = ['perfil', 'piezas', 'legal'].map((n) => est.archivos.get(`datos/${n}.json`)?.sha).join();
  return { est, conflicto: est.commit !== E.base.commit && datos !== E.base.datos };
}
export async function publicar(est, { alProgreso, alEsperar }) {
  await guardarYa();
  const foto = copia({ perfil: E.perfil, piezas: E.piezas, legal: E.legal });
  const lista = cambios(), usados = referencias(foto), cs = [];
  const faltan = [];
  for (const r of usados) {
    if (E.archivos.has(r)) { if (!est.archivos.has(r)) cs.push({ ruta: r, blob: E.archivos.get(r) }); }
    else if (!est.archivos.has(r)) { if (E.recientes.has(r)) cs.push({ ruta: r, blob: E.recientes.get(r) }); else faltan.push(r); }
  }
  if (faltan.length) throw new Error('Faltan archivos que ya no están en la web. Vuelve a subirlos: ' + faltan.join(', '));
  for (const r of referencias(E.publicado)) if (!usados.has(r) && est.archivos.has(r)) cs.push({ ruta: r, borrar: true });
  const id = azar() + azar();
  cs.push({ ruta: 'datos/perfil.json', texto: json(foto.perfil) }, { ruta: 'datos/piezas.json', texto: json({ piezas: foto.piezas }) }, { ruta: 'datos/legal.json', texto: json(foto.legal) }, { ruta: 'datos/version.json', texto: json({ id }) });
  const titulo = lista.length === 1 ? lista[0].join(' ') : `Publicación con ${lista.length} cambios`;
  const mensaje = titulo + (lista.length > 1 ? '\n\n' + lista.map((x) => '- ' + x.join(' ')).join('\n') : '');
  const commit = await E.gh.publicar({ base: est, cambios: cs, mensaje, subidos, alProgreso, alEsperar });
  // A partir de aquí ya está publicado
  subidos.clear();
  E.publicado = foto;
  for (const c of cs) if (c.blob) {
    E.recientes.set(c.ruta, c.blob); await bd.guardarArchivo('pub:' + c.ruta, c.blob);
    E.archivos.delete(c.ruta); await bd.quitarArchivo(c.ruta);
  }
  await guardarYa();
  fijarBase(await E.gh.estado(commit));
  await guardarYa(); oyentes.forEach((f) => f());
  return id;
}
export async function restaurar(commit, fecha) {
  const [hoy, antes] = [await E.gh.estado(), await E.gh.estado(commit)];
  if (!antes.archivos.has('datos/legal.json')) throw new Error('Esa versión es anterior al panel y no se puede restaurar.');
  const mio = (r) => /^(datos|piezas|archivos)\//.test(r) && r !== 'datos/version.json';
  const cs = [];
  for (const [r, a] of antes.archivos) if (mio(r) && hoy.archivos.get(r)?.sha !== a.sha) cs.push({ ruta: r, sha: a.sha });
  for (const r of hoy.archivos.keys()) if (mio(r) && !antes.archivos.has(r)) cs.push({ ruta: r, borrar: true });
  if (!cs.length) throw new Error('La web ya está como en esa versión.');
  const id = azar() + azar();
  cs.push({ ruta: 'datos/version.json', texto: json({ id }) });
  await E.gh.publicar({ base: hoy, cambios: cs, mensaje: 'Restaurar la versión del ' + fecha });
  await descartar();
  return id;
}
/** Espera a que GitHub Pages sirva la versión recién publicada */
export async function esperarWeb(id, direccion, minutos = 12) {
  const fin = Date.now() + minutos * 60000;
  while (Date.now() < fin) {
    try { const r = await fetch(`${direccion}datos/version.json?t=${Date.now()}`, { cache: 'no-store' }); if (r.ok && (await r.json()).id === id) {
      for (const r2 of E.recientes.keys()) await bd.quitarArchivo('pub:' + r2);
      E.recientes.clear(); urls.clear();
      return true;
    } } catch { /* todavía no */ }
    await new Promise((ok) => setTimeout(ok, 8000));
  }
  return false;
}
export const olvidar = async () => { await bd.vaciar(); };
