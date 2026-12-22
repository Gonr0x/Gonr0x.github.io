/* Lectura de GLB, versión 2K y extracción de mapas, sin tocar el archivo original */
import { aJpg } from './imagenes.js';

const TOPE_NORMAL = 2048, TOPE_ALTA = 4096;
const ADMITIDAS = new Set(['KHR_draco_mesh_compression', 'KHR_materials_unlit', 'KHR_materials_emissive_strength', 'KHR_materials_clearcoat', 'KHR_materials_ior', 'KHR_materials_sheen', 'KHR_materials_specular', 'KHR_materials_transmission', 'KHR_materials_volume', 'KHR_materials_iridescence', 'KHR_materials_anisotropy', 'KHR_materials_dispersion', 'KHR_materials_bump', 'EXT_materials_bump', 'KHR_texture_basisu', 'KHR_texture_transform', 'KHR_mesh_quantization', 'KHR_lights_punctual', 'EXT_texture_webp', 'EXT_texture_avif', 'EXT_meshopt_compression', 'KHR_meshopt_compression', 'EXT_mesh_gpu_instancing']);

export function leerGlb(buffer) {
  const v = new DataView(buffer);
  if (buffer.byteLength < 20 || v.getUint32(0, true) !== 0x46546C67) throw new Error('No es un archivo GLB válido.');
  if (v.getUint32(4, true) !== 2) throw new Error('Es un GLB antiguo (versión 1). Expórtalo de nuevo como glTF 2.0.');
  if (v.getUint32(8, true) > buffer.byteLength) throw new Error('El archivo está incompleto. Vuelve a exportarlo.');
  let p = 12, json, bin = new Uint8Array(0);
  while (p + 8 <= buffer.byteLength) {
    const n = v.getUint32(p, true), t = v.getUint32(p + 4, true); p += 8;
    if (p + n > buffer.byteLength) throw new Error('El archivo está incompleto. Vuelve a exportarlo.');
    if (t === 0x4E4F534A) { try { json = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, p, n))); } catch { throw new Error('El GLB está dañado.'); } }
    else if (t === 0x004E4942) bin = new Uint8Array(buffer, p, n);
    p += n;
  }
  if (!json) throw new Error('El GLB está dañado.');
  return { json, bin };
}

function escribirGlb(json, partes, largoBin) {
  const j = new TextEncoder().encode(JSON.stringify(json));
  const nj = Math.ceil(j.length / 4) * 4, nb = Math.ceil(largoBin / 4) * 4;
  const res = new Uint8Array(12 + 8 + nj + 8 + nb), v = new DataView(res.buffer);
  v.setUint32(0, 0x46546C67, true); v.setUint32(4, 2, true); v.setUint32(8, res.length, true);
  v.setUint32(12, nj, true); v.setUint32(16, 0x4E4F534A, true);
  res.fill(32, 20, 20 + nj); res.set(j, 20);
  v.setUint32(20 + nj, nb, true); v.setUint32(24 + nj, 0x004E4942, true);
  for (const { en, datos } of partes) res.set(datos, 28 + nj + en);
  return res.buffer;
}

const bytesDe = ({ json, bin }, i) => {
  const im = json.images[i];
  if (im.bufferView === undefined) return null;
  const b = json.bufferViews[im.bufferView];
  return bin.subarray(b.byteOffset || 0, (b.byteOffset || 0) + b.byteLength);
};

async function medir(glb) {
  const res = [];
  for (let i = 0; i < (glb.json.images || []).length; i++) {
    const im = glb.json.images[i], b = bytesDe(glb, i);
    if (!b) throw new Error('El GLB tiene texturas en archivos aparte. Expórtalo como “glTF Binary (.glb)” con las imágenes incluidas.');
    if (im.mimeType === 'image/ktx2') {
      const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
      res.push({ ktx2: true, ancho: v.getUint32(20, true), alto: v.getUint32(24, true) });
      continue;
    }
    let mapa;
    try { mapa = await createImageBitmap(new Blob([b], { type: im.mimeType }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); } catch { throw new Error(`La textura “${im.name || i + 1}” del GLB está dañada.`); }
    res.push({ ancho: mapa.width, alto: mapa.height });
    mapa.close();
  }
  return res;
}

export async function analizar(buffer) {
  const glb = leerGlb(buffer), { json } = glb, avisos = [];
  const raras = (json.extensionsRequired || []).filter((x) => !ADMITIDAS.has(x));
  if (raras.length) throw new Error('El visor no admite esta función del modelo: ' + raras.join(', ') + '.');
  let tris = 0, sinUv = false, sinNormal = false;
  const contar = (m) => {
    for (const pr of json.meshes[m].primitives) {
      const n = pr.indices !== undefined ? json.accessors[pr.indices].count : json.accessors[pr.attributes.POSITION]?.count || 0;
      const modo = pr.mode ?? 4;
      tris += modo === 4 ? n / 3 : modo === 5 || modo === 6 ? Math.max(0, n - 2) : 0;
      if (pr.attributes.TEXCOORD_0 === undefined) sinUv = true;
      if (pr.attributes.NORMAL === undefined) sinNormal = true;
    }
  };
  const vistos = new Set();
  const nodo = (i) => { if (vistos.has(i)) return; vistos.add(i); const n = json.nodes[i]; if (n.mesh !== undefined) contar(n.mesh); (n.children || []).forEach(nodo); };
  (json.scenes?.[json.scene || 0]?.nodes || []).forEach(nodo);
  if (!tris) throw new Error('El modelo no tiene ninguna malla que mostrar.');
  const texturas = await medir(glb);
  if (!texturas.length) avisos.push('No tiene texturas: se verá con el color liso del material.');
  if (sinUv && texturas.length) avisos.push('Alguna malla no tiene UVs, así que sus texturas no se verán.');
  if (sinNormal) avisos.push('Alguna malla no tiene normales exportadas: se verá facetada.');
  return {
    triangulos: Math.round(tris), materiales: (json.materials || []).length, animaciones: (json.animations || []).length,
    texturas: texturas.length, maxTextura: Math.max(0, ...texturas.map((t) => Math.max(t.ancho, t.alto))),
    ktx2: texturas.some((t) => t.ktx2), avisos
  };
}

/** Devuelve un GLB con las texturas limitadas a `tope` píxeles, o null si ya cabían */
async function reducir(buffer, tope) {
  const glb = leerGlb(buffer), json = structuredClone(glb.json), medidas = await medir(glb);
  if (medidas.some((m) => m.ktx2 && Math.max(m.ancho, m.alto) > tope)) return null;
  if (!medidas.some((m) => Math.max(m.ancho, m.alto) > tope)) return null;
  const nuevas = new Map();
  for (let i = 0; i < medidas.length; i++) {
    const k = tope / Math.max(medidas[i].ancho, medidas[i].alto);
    if (k >= 1) continue;
    const im = json.images[i];
    const mapa = await createImageBitmap(new Blob([bytesDe(glb, i)], { type: im.mimeType }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(mapa.width * k)); c.height = Math.max(1, Math.round(mapa.height * k));
    const x = c.getContext('2d', { willReadFrequently: true });
    x.imageSmoothingQuality = 'high'; x.drawImage(mapa, 0, 0, c.width, c.height);
    mapa.close();
    let tipo = im.mimeType;
    if (tipo === 'image/png') { // sin transparencia, JPG pesa mucho menos
      const d = x.getImageData(0, 0, c.width, c.height).data;
      let opaca = true;
      for (let j = 3; j < d.length; j += 4) if (d[j] < 255) { opaca = false; break; }
      if (opaca) tipo = 'image/jpeg';
    }
    const b = await new Promise((ok) => c.toBlob(ok, tipo, 0.92));
    if (!b || b.type !== tipo) throw new Error('Este navegador no puede reducir las texturas del modelo. Prueba con Chrome.');
    im.mimeType = tipo;
    nuevas.set(im.bufferView, new Uint8Array(await b.arrayBuffer()));
  }
  // Recoloca los bloques de datos con sus nuevos tamaños
  const partes = []; let pos = 0;
  json.bufferViews.forEach((bv, i) => {
    const mover = (o, datos) => { pos = Math.ceil(pos / 8) * 8; partes.push({ en: pos, datos }); o.byteOffset = pos; o.byteLength = datos.length; pos += datos.length; };
    if (nuevas.has(i)) return mover(bv, nuevas.get(i));
    for (const o of [bv, bv.extensions?.EXT_meshopt_compression, bv.extensions?.KHR_meshopt_compression]) {
      if (o && o.buffer === 0) { const en = o.byteOffset || 0; mover(o, glb.bin.subarray(en, en + o.byteLength)); }
    }
  });
  json.buffers[0].byteLength = pos;
  return escribirGlb(json, partes, pos);
}

/** Crea las versiones normal (hasta 2K) y alta (hasta 4K) */
export async function preparar(buffer) {
  const info = await analizar(buffer);
  const alta = info.maxTextura > TOPE_ALTA ? await reducir(buffer, TOPE_ALTA) : null;
  const normal = info.maxTextura > TOPE_NORMAL ? await reducir(buffer, TOPE_NORMAL) : null;
  if (info.ktx2 && info.maxTextura > TOPE_NORMAL && !normal) info.avisos.push('Sus texturas KTX2 no se pueden reducir aquí. Sube tú la versión 2K en “Versión ligera”.');
  if (alta) info.avisos.push('Las texturas pasaban de 4K y se han reducido a 4K.');
  return { info, normal: normal || buffer, alta: normal ? alta || buffer : null };
}

export const etiquetaK = (px) => px >= 1024 ? Math.round(px / 1024) + 'K' : px ? px + ' px' : '';

/** Miniaturas de los mapas del primer material que tenga texturas */
export async function extraerMapas(buffer) {
  const glb = leerGlb(buffer), { json } = glb;
  const fuente = (t) => { const x = t && json.textures?.[t.index]; return x ? x.source ?? x.extensions?.EXT_texture_webp?.source : undefined; };
  const m = (json.materials || []).find((x) => x.pbrMetallicRoughness?.baseColorTexture || x.normalTexture);
  if (!m) return [];
  const p = m.pbrMetallicRoughness || {};
  const lista = [['Base Color', p.baseColorTexture], ['Normal', m.normalTexture], ['Roughness', p.metallicRoughnessTexture, 1], ['Metallic', p.metallicRoughnessTexture, 2], ['AO', m.occlusionTexture, 0], ['Emissive', m.emissiveTexture]];
  const res = [];
  for (const [nombre, tex, canal] of lista) {
    const i = fuente(tex);
    if (i === undefined || json.images[i].mimeType === 'image/ktx2') continue;
    const b = bytesDe(glb, i); if (!b) continue;
    const mapa = await createImageBitmap(new Blob([b], { type: json.images[i].mimeType }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const c = document.createElement('canvas'); c.width = c.height = 512;
    const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high';
    x.drawImage(mapa, 0, 0, 512, 512); mapa.close();
    const d = x.getImageData(0, 0, 512, 512);
    for (let j = 0; j < d.data.length; j += 4) {
      if (canal !== undefined) d.data[j] = d.data[j + 1] = d.data[j + 2] = d.data[j + canal];
      d.data[j + 3] = 255;
    }
    x.putImageData(d, 0, 0);
    res.push({ nombre, blob: await aJpg(c, 0.86) });
  }
  return res;
}
