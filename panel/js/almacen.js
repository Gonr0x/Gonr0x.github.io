/* Borrador guardado en este navegador (IndexedDB) */
let bd;
const abrir = () => bd ||= new Promise((ok, mal) => {
  const p = indexedDB.open('panel-portfolio', 1);
  p.onupgradeneeded = () => { p.result.createObjectStore('datos'); p.result.createObjectStore('archivos'); };
  p.onsuccess = () => ok(p.result);
  p.onerror = () => mal(new Error('El navegador no permite guardar el borrador. ¿Estás en modo privado?'));
});
async function op(tienda, modo, fn) {
  const t = (await abrir()).transaction(tienda, modo);
  const r = fn(t.objectStore(tienda));
  return new Promise((ok, mal) => {
    t.oncomplete = () => ok(r?.result);
    t.onerror = t.onabort = () => mal(new Error(t.error?.name === 'QuotaExceededError' ? 'No queda espacio en este navegador para guardar el borrador. Publica o descarta cambios.' : 'No se pudo guardar el borrador.'));
  });
}
export const leer = (k) => op('datos', 'readonly', (s) => s.get(k));
export const guardar = (k, v) => op('datos', 'readwrite', (s) => s.put(v, k));
export const quitar = (k) => op('datos', 'readwrite', (s) => s.delete(k));
export const guardarArchivo = (ruta, blob) => op('archivos', 'readwrite', (s) => s.put(blob, ruta));
export const quitarArchivo = (ruta) => op('archivos', 'readwrite', (s) => s.delete(ruta));
export async function archivos() {
  const [k, v] = await Promise.all([op('archivos', 'readonly', (s) => s.getAllKeys()), op('archivos', 'readonly', (s) => s.getAll())]);
  return new Map(k.map((x, i) => [x, v[i]]));
}
export async function vaciar() {
  await op('datos', 'readwrite', (s) => s.clear());
  await op('archivos', 'readwrite', (s) => s.clear());
}

/* Copia de seguridad: "PFB1" + longitud + JSON + archivos seguidos */
export async function crearCopia(estado, mapa) {
  const lista = [...mapa].map(([ruta, b]) => ({ ruta, tam: b.size, tipo: b.type }));
  const cab = new TextEncoder().encode(JSON.stringify({ estado, lista }));
  return new Blob(['PFB1', new Uint32Array([cab.length]), cab, ...[...mapa.values()]]);
}
export async function leerCopia(f) {
  if (await f.slice(0, 4).text() !== 'PFB1') throw new Error('Ese archivo no es una copia del panel.');
  const n = new Uint32Array(await f.slice(4, 8).arrayBuffer())[0];
  const { estado, lista } = JSON.parse(await f.slice(8, 8 + n).text());
  if (!estado?.perfil || !Array.isArray(estado?.piezas)) throw new Error('La copia está incompleta.');
  const mapa = new Map(); let p = 8 + n;
  for (const a of lista) { mapa.set(a.ruta, f.slice(p, p + a.tam, a.tipo)); p += a.tam; }
  if (p !== f.size) throw new Error('La copia está dañada o incompleta.');
  return { estado, mapa };
}
