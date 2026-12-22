/* Protección de modelos (.p3d). La usan el visor de la web y el panel.
   No cambies la clave: los modelos ya publicados dejarían de abrirse. */
const CLAVE = '691a8830217e02715065a95492268eff07f57fb4c48d610a';
const CABECERA = [80, 51, 68, 50]; // "P3D2"

function mezclar(datos, sal) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < CLAVE.length; i++) { h ^= CLAVE.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  for (const b of sal) { h ^= b; h = Math.imul(h, 16777619) >>> 0; }
  if (!h) h = 1;
  const res = new Uint8Array(datos.length);
  for (let i = 0; i < datos.length; i++) {
    h ^= h << 13; h ^= h >>> 17; h ^= h << 5;
    res[i] = datos[i] ^ (h & 255);
  }
  return res;
}

export const estaProtegido = (b) => { const d = new Uint8Array(b, 0, 4); return CABECERA.every((v, i) => d[i] === v); };

/** GLB → P3D. Cada archivo lleva su propia sal aleatoria. */
export function proteger(buffer) {
  const sal = crypto.getRandomValues(new Uint8Array(16));
  const cuerpo = mezclar(new Uint8Array(buffer), sal);
  const res = new Uint8Array(20 + cuerpo.length);
  res.set(CABECERA); res.set(sal, 4); res.set(cuerpo, 20);
  return res;
}

/** P3D → GLB */
export function desproteger(buffer) {
  const d = new Uint8Array(buffer);
  return mezclar(d.subarray(20), d.subarray(4, 20)).buffer;
}
