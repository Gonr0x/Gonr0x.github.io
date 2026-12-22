/* Preparación de imágenes y vídeos, siempre en este ordenador */
const FONDO = '#15171B';

export async function abrirImagen(f) {
  if (!/^image\/(jpeg|png|webp)$/.test(f.type)) throw new Error(`“${f.name || 'archivo'}” no sirve: usa JPG, PNG o WebP.`);
  try { return await createImageBitmap(f); } catch { throw new Error(`“${f.name || 'archivo'}” está dañado o no se puede leer.`); }
}
export const aJpg = (lienzo, calidad) => new Promise((ok, mal) => lienzo.toBlob((b) => b ? ok(b) : mal(new Error('No se pudo comprimir la imagen.')), 'image/jpeg', calidad));

/** Reduce a un ancho máximo sin recortar */
export async function comprimir(f, max = 2560, calidad = 0.88) {
  const im = await abrirImagen(f);
  const k = Math.min(1, max / Math.max(im.width, im.height));
  const c = document.createElement('canvas');
  c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
  const x = c.getContext('2d');
  x.fillStyle = FONDO; x.fillRect(0, 0, c.width, c.height);
  x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, c.width, c.height);
  const blob = await aJpg(c, calidad);
  const res = { blob, ancho: im.width, alto: im.height };
  im.close();
  return res;
}

/** Recorta a un tamaño exacto. cx y cy (0-1) eligen el centro y zoom acerca. */
export async function recortar(f, an, al, { cx = 0.5, cy = 0.5, zoom = 1 } = {}, calidad = 0.86) {
  const im = await abrirImagen(f);
  const k = Math.max(an / im.width, al / im.height) * zoom;
  const w = an / k, h = al / k;
  const c = document.createElement('canvas'); c.width = an; c.height = al;
  const x = c.getContext('2d');
  x.fillStyle = FONDO; x.fillRect(0, 0, an, al);
  x.imageSmoothingQuality = 'high';
  x.drawImage(im, (im.width - w) * cx, (im.height - h) * cy, w, h, 0, 0, an, al);
  im.close();
  return aJpg(c, calidad);
}

const CANALES = [
  ['Normal', /normal|_nrm|_nor(?![a-z])|_n(?![a-z])/i], ['Roughness', /rough|_rgh|_r(?![a-z])/i], ['Metallic', /metal|_mtl|_m(?![a-z])/i],
  ['AO', /occlusion|(^|[^a-z])ao(?![a-z])/i], ['Emissive', /emiss|_emi|_e(?![a-z])/i], ['Height', /height|displace|_h(?![a-z])/i],
  ['Opacity', /opacity|alpha/i], ['Base Color', /base|albedo|diffuse|color|_bc|_d(?![a-z])/i]
];
export const NOMBRES_MAPA = ['Base Color', 'Normal', 'Roughness', 'Metallic', 'AO', 'Emissive', 'Height', 'Opacity', 'UVs'];
export function canalPorNombre(nombre) {
  const base = nombre.replace(/\.[^.]+$/, '');
  return CANALES.find(([, re]) => re.test(base))?.[0] || '';
}

export function revisarVideo(f) {
  if (!/^video\/(mp4|webm)$/.test(f.type)) return Promise.reject(new Error('El turntable tiene que ser MP4 o WebM.'));
  return new Promise((ok, mal) => {
    const v = document.createElement('video'); const url = URL.createObjectURL(f);
    const fin = (fn) => { clearTimeout(t); v.removeAttribute('src'); URL.revokeObjectURL(url); fn(); };
    const falla = () => fin(() => mal(new Error('El navegador no puede reproducir ese vídeo. Expórtalo como MP4 con códec H.264.')));
    const t = setTimeout(falla, 20000);
    v.preload = 'metadata'; v.muted = true;
    v.onloadedmetadata = () => v.videoWidth ? fin(() => ok({ ancho: v.videoWidth, alto: v.videoHeight, segundos: Math.round(v.duration) })) : falla();
    v.onerror = falla;
    v.src = url;
  });
}
