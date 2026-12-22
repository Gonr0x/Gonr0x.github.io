/* =========================================================
   Visor 3D con canales PBR (Three.js)
   - Carga modelos .glb y archivos protegidos .p3d
   - Canales: Final, Base Color, Normal, Roughness, Metallic, AO, Emissive, Wireframe
   - Calidad estándar / alta (alta solo en ordenador)
   ========================================================= */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { estaProtegido, desproteger } from './proteccion.js';

const LIBS = new URL('./vendor/three/addons/libs/', import.meta.url).href;
const COLOR_ALAMBRE = 0x4FD1C5;


export const CANALES = [
  { id: 'final', nombre: 'Final', info: 'Final render with PBR lighting' },
  { id: 'base', nombre: 'Base Color', info: 'Albedo: pure color, no light or shadow' },
  { id: 'normal', nombre: 'Normal', info: 'Tangent-space normal map' },
  { id: 'roughness', nombre: 'Roughness', info: 'Black is glossy, white is matte' },
  { id: 'metallic', nombre: 'Metallic', info: 'White is metal' },
  { id: 'ao', nombre: 'AO', info: 'Ambient occlusion' },
  { id: 'emissive', nombre: 'Emissive', info: 'Emitted light' },
  { id: 'wireframe', nombre: 'Wireframe', info: 'Mesh topology' }
];

export const movimientoReducido = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
export const esOrdenador = () => window.matchMedia('(pointer: fine) and (min-width: 1024px)').matches;

/* ---------- material que muestra un canal de textura en bruto ---------- */
const VERTICE = /* glsl */`
  varying vec2 vUv;
  #include <common>
  #include <skinning_pars_vertex>
  #include <morphtarget_pars_vertex>
  void main() {
    vUv = uv;
    #include <skinbase_vertex>
    #include <begin_vertex>
    #include <morphtarget_vertex>
    #include <skinning_vertex>
    #include <project_vertex>
  }`;
const FRAGMENTO = /* glsl */`
  uniform sampler2D mapa;
  uniform bool tieneMapa;
  uniform mat3 uvMapa;
  uniform vec3 factor;
  uniform int modo; // 0 color sRGB · 1 RGB en bruto · 2 R · 3 G · 4 B
  uniform sampler2D mapaAlfa;
  uniform bool usaAlfa;
  uniform mat3 uvAlfa;
  uniform float corteAlfa;
  varying vec2 vUv;
  vec3 aSRGB(vec3 c) {
    c = max(c, vec3(0.0));
    return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
  }
  void main() {
    if (usaAlfa && texture2D(mapaAlfa, (uvAlfa * vec3(vUv, 1.0)).xy).a < corteAlfa) discard;
    vec3 t = tieneMapa ? texture2D(mapa, (uvMapa * vec3(vUv, 1.0)).xy).rgb : vec3(1.0);
    vec3 c;
    if (modo == 0) c = aSRGB(t * factor);
    else if (modo == 1) c = tieneMapa ? t : vec3(0.5, 0.5, 1.0);
    else if (modo == 2) c = vec3(t.r * factor.x);
    else if (modo == 3) c = vec3(t.g * factor.x);
    else c = vec3(t.b * factor.x);
    gl_FragColor = vec4(c, 1.0);
  }`;

function materialCanal(orig, canal) {
  let mapa = null, modo = 0, factor = new THREE.Vector3(1, 1, 1);
  switch (canal) {
    case 'base':
      mapa = orig.map; modo = 0;
      if (orig.color) factor.set(orig.color.r, orig.color.g, orig.color.b);
      break;
    case 'normal':
      mapa = orig.normalMap; modo = 1;
      break;
    case 'roughness':
      mapa = orig.roughnessMap; modo = 3; factor.setScalar(orig.roughness ?? 1);
      break;
    case 'metallic':
      mapa = orig.metalnessMap; modo = 4; factor.setScalar(orig.metalness ?? 0);
      break;
    case 'ao':
      mapa = orig.aoMap; modo = 2; factor.setScalar(1);
      break;
    case 'emissive': {
      mapa = orig.emissiveMap; modo = 0;
      const e = orig.emissive || new THREE.Color(0, 0, 0);
      const k = orig.emissiveIntensity ?? 1;
      factor.set(e.r * k, e.g * k, e.b * k);
      break;
    }
  }
  const matriz = (tex) => { if (!tex) return new THREE.Matrix3(); tex.updateMatrix(); return tex.matrix.clone(); };
  const alfa = orig.alphaTest > 0 && orig.map ? orig.map : null;
  return new THREE.ShaderMaterial({
    vertexShader: VERTICE,
    fragmentShader: FRAGMENTO,
    side: orig.side,
    uniforms: {
      mapa: { value: mapa || null },
      tieneMapa: { value: !!mapa },
      uvMapa: { value: matriz(mapa) },
      factor: { value: factor },
      modo: { value: modo },
      mapaAlfa: { value: alfa },
      usaAlfa: { value: !!alfa },
      uvAlfa: { value: matriz(alfa) },
      corteAlfa: { value: orig.alphaTest || 0 }
    }
  });
}

async function descargar(url, alProgreso) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('No se pudo cargar ' + url + ' (' + r.status + ')');
  const total = Number(r.headers.get('content-length')) || 0;
  if (!r.body || !total) return r.arrayBuffer();
  const lector = r.body.getReader();
  const trozos = []; let recibido = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    trozos.push(value); recibido += value.length;
    alProgreso(Math.min(recibido / total, 1));
  }
  const res = new Uint8Array(recibido); let p = 0;
  for (const t of trozos) { res.set(t, p); p += t.length; }
  return res.buffer;
}

/* ---------- el visor ---------- */
export class Visor {
  constructor(lienzo, { alCargar, alProgreso, alError } = {}) {
    this.lienzo = lienzo;
    this.cb = { alCargar, alProgreso, alError };
    this.canal = 'final';
    this.modelo = null;
    this.mallas = [];
    this.visible = true;

    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.NeutralToneMapping;
    r.toneMappingExposure = 1.0;
    r.setClearColor(0x000000, 0);
    lienzo.appendChild(r.domElement);
    r.domElement.setAttribute('aria-label', 'Interactive 3D viewer: drag to rotate the model');
    r.domElement.addEventListener('contextmenu', (e) => e.preventDefault());

    this.escena = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(r);
    this.escena.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    const luz = new THREE.DirectionalLight(0xffffff, 1.2);
    luz.position.set(3, 4, 2);
    this.escena.add(luz);

    this.camara = new THREE.PerspectiveCamera(35, 1, 0.01, 1000);
    this.controles = new OrbitControls(this.camara, r.domElement);
    this.controles.enableDamping = true;
    this.controles.dampingFactor = 0.08;
    this.controles.autoRotateSpeed = 1.2;
    this.controles.autoRotate = !movimientoReducido();
    this.controles.addEventListener('start', () => {
      this.controles.autoRotate = false;
      clearTimeout(this._reanudar);
    });
    this.controles.addEventListener('end', () => {
      clearTimeout(this._reanudar);
      if (!movimientoReducido()) this._reanudar = setTimeout(() => { this.controles.autoRotate = true; }, 6000);
    });

    this.reloj = new THREE.Timer();
    this.mezclador = null;

    const gltf = this.cargador = new GLTFLoader();
    const draco = new DRACOLoader().setDecoderPath(LIBS + 'draco/gltf/');
    const ktx2 = new KTX2Loader().setTranscoderPath(LIBS + 'basis/').detectSupport(r);
    gltf.setDRACOLoader(draco).setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder);

    this.matCache = new Map();
    this.matOscuro = new THREE.MeshBasicMaterial({ color: 0x15181C, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    this.matAlambre = new THREE.MeshBasicMaterial({ color: COLOR_ALAMBRE, wireframe: true, transparent: true, opacity: 0.85 });

    this._ajustar = () => {
      const w = lienzo.clientWidth, h = lienzo.clientHeight;
      if (!w || !h) return;
      r.setSize(w, h, false);
      this.camara.aspect = w / h;
      this.camara.updateProjectionMatrix();
    };
    this._ro = new ResizeObserver(this._ajustar);
    this._ro.observe(lienzo);
    this._io = new IntersectionObserver(([e]) => { this.visible = e.isIntersecting; });
    this._io.observe(lienzo);
    this._ajustar();

    r.setAnimationLoop(() => {
      this.reloj.update();
      if (!this.visible || document.hidden) return;
      const dt = Math.min(this.reloj.getDelta(), 0.1);
      if (this.mezclador) this.mezclador.update(dt);
      this.controles.update();
      r.render(this.escena, this.camara);
    });
  }

  async cargar(url) {
    const token = (this._token = Symbol());
    const prog = (p) => this.cb.alProgreso && this.cb.alProgreso(p);
    prog(0);
    try {
      const base = new URL(url, document.baseURI).href;
      let datos = await descargar(base, prog);
      if (estaProtegido(datos)) datos = desproteger(datos);
      const gltf = await this.cargador.parseAsync(datos, base.slice(0, base.lastIndexOf('/') + 1));
      if (token !== this._token) return;
      this._colocar(gltf);
      prog(1);
      this.cb.alCargar && this.cb.alCargar(this.estadisticas());
    } catch (err) {
      console.error(err);
      this.cb.alError && this.cb.alError(err);
    }
  }

  _colocar(gltf) {
    const conservarVista = !!this.modelo;
    const vista = conservarVista ? { pos: this.camara.position.clone(), obj: this.controles.target.clone() } : null;
    this._quitarModelo();
    const modelo = this.modelo = gltf.scene;
    this.mallas = [];
    this.tieneEmision = false;
    modelo.traverse((o) => {
      if (!o.isMesh) return;
      o.userData.matOriginal = o.material;
      this.mallas.push(o);
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (m.emissiveMap || (m.emissive && (m.emissive.r + m.emissive.g + m.emissive.b) > 0.001)) this.tieneEmision = true;
      }
    });
    this.escena.add(modelo);
    if (gltf.animations && gltf.animations.length) {
      this.mezclador = new THREE.AnimationMixer(modelo);
      for (const clip of gltf.animations) this.mezclador.clipAction(clip).play();
    }
    if (conservarVista) {
      this.camara.position.copy(vista.pos);
      this.controles.target.copy(vista.obj);
    } else {
      this.encuadrar();
    }
    this.ponerCanal(this.canal);
  }

  encuadrar() {
    const caja = new THREE.Box3().setFromObject(this.modelo);
    const esfera = caja.getBoundingSphere(new THREE.Sphere());
    const r = esfera.radius || 1;
    const fovV = THREE.MathUtils.degToRad(this.camara.fov);
    const fovH = 2 * Math.atan(Math.tan(fovV / 2) * (this.camara.aspect || 1));
    const dist = r / Math.sin(Math.min(fovV, fovH) / 2) * 0.92;
    const dir = new THREE.Vector3(1, 0.45, 1.25).normalize();
    this.controles.target.copy(esfera.center);
    this.camara.position.copy(esfera.center).addScaledVector(dir, dist);
    this.camara.near = dist / 100; this.camara.far = dist * 100;
    this.camara.updateProjectionMatrix();
    this.controles.minDistance = r * 0.6;
    this.controles.maxDistance = dist * 3;
    this.controles.update();
  }

  ponerCanal(canal) {
    this.canal = canal;
    if (!this.modelo) return;
    for (const malla of this.mallas) {
      if (malla.userData.alambre) malla.userData.alambre.visible = false;
      const orig = malla.userData.matOriginal;
      if (canal === 'final') { malla.material = orig; continue; }
      if (canal === 'wireframe') {
        if (malla.isSkinnedMesh) { malla.material = this.matAlambre; continue; }
        malla.material = this.matOscuro;
        if (!malla.userData.alambre) {
          const a = new THREE.Mesh(malla.geometry, this.matAlambre);
          a.raycast = () => {};
          malla.add(a); malla.userData.alambre = a;
        }
        malla.userData.alambre.visible = true;
        continue;
      }
      const conv = (m) => {
        const clave = m.uuid + ':' + canal;
        if (!this.matCache.has(clave)) this.matCache.set(clave, materialCanal(m, canal));
        return this.matCache.get(clave);
      };
      malla.material = Array.isArray(orig) ? orig.map(conv) : conv(orig);
    }
  }

  /** Imagen JPG de lo que se ve ahora (la usa el panel) */
  capturar(ancho, alto) {
    const r = this.renderer, tam = r.getSize(new THREE.Vector2()), pr = r.getPixelRatio();
    r.setPixelRatio(1); r.setSize(ancho, alto, false); r.setClearColor(0x15171B, 1);
    this.camara.aspect = ancho / alto; this.camara.updateProjectionMatrix();
    r.render(this.escena, this.camara);
    const copia = document.createElement('canvas'); copia.width = ancho; copia.height = alto;
    copia.getContext('2d').drawImage(r.domElement, 0, 0);
    r.setPixelRatio(pr); r.setSize(tam.x, tam.y, false); r.setClearColor(0x000000, 0);
    this.camara.aspect = tam.x / tam.y; this.camara.updateProjectionMatrix();
    return new Promise((ok) => copia.toBlob(ok, 'image/jpeg', 0.92));
  }

  estadisticas() {
    let tris = 0, maxTex = 0;
    const vistos = new Set();
    for (const m of this.mallas) {
      const g = m.geometry;
      tris += g.index ? g.index.count / 3 : (g.attributes.position?.count || 0) / 3;
      const mats = Array.isArray(m.userData.matOriginal) ? m.userData.matOriginal : [m.userData.matOriginal];
      for (const mat of mats) for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap']) {
        const t = mat[k]; if (!t || vistos.has(t)) continue; vistos.add(t);
        const img = t.image; const w = img && (img.width || (img.data && img.width)) || 0;
        maxTex = Math.max(maxTex, w || 0);
      }
    }
    return { triangulos: Math.round(tris), texturaMax: maxTex, emision: this.tieneEmision };
  }

  _quitarModelo() {
    if (!this.modelo) return;
    this.escena.remove(this.modelo);
    const texturas = new Set();
    this.modelo.traverse((o) => {
      if (!o.isMesh || !o.userData.matOriginal) return; // los alambres comparten geometría
      o.geometry.dispose();
      const mats = Array.isArray(o.userData.matOriginal) ? o.userData.matOriginal : [o.userData.matOriginal];
      for (const m of mats) {
        for (const v of Object.values(m)) if (v && v.isTexture) texturas.add(v);
        m.dispose();
      }
    });
    texturas.forEach((t) => t.dispose());
    for (const m of this.matCache.values()) m.dispose();
    this.matCache.clear();
    if (this.mezclador) { this.mezclador.stopAllAction(); this.mezclador = null; }
    this.modelo = null;
  }

  destruir() {
    this.renderer.setAnimationLoop(null);
    this._quitarModelo();
    this._ro.disconnect(); this._io.disconnect();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

/* ---------- componente completo con controles ---------- */
const formatoTris = (n) => n >= 1000 ? (n / 1000).toFixed(n >= 100000 ? 0 : 1) + 'k tris' : n + ' tris';
export { formatoTris };

/**
 * Monta el visor con su interfaz dentro de `contenedor`.
 * pieza: objeto de datos/piezas.json
 * opciones.grande: lienzo más alto (página de pieza)
 * opciones.cabecera: texto de la barra superior
 */
export function montarVisor(contenedor, pieza, opciones = {}) {
  contenedor.classList.add('visor');
  contenedor.innerHTML = `
    <div class="visor-cabeza mono">
      <span class="visor-titulo"></span>
      <span class="canal-activo">Final</span>
    </div>
    <div class="visor-lienzo${opciones.grande ? ' grande' : ''}">
      <div class="visor-carga" role="status"><span class="texto-carga">Loading model…</span><div class="barra"><span></span></div></div>
      <p class="visor-info">Final render with PBR lighting</p>
    </div>
    <div class="visor-pie">
      <div class="canales" role="group" aria-label="PBR channels"></div>
      <div class="calidad" hidden>
        <div class="calidad-botones" role="group" aria-label="Texture quality">
          <button type="button" data-calidad="normal" aria-pressed="true"></button>
          <button type="button" data-calidad="alta" aria-pressed="false"></button>
        </div>
        <span class="calidad-nota">Fast loading</span>
      </div>
    </div>`;
  const $ = (s) => contenedor.querySelector(s);
  $('.visor-titulo').textContent = opciones.cabecera || (pieza.nombre + ' · 3D viewer');
  const lienzo = $('.visor-lienzo');
  const carga = $('.visor-carga');
  const barra = $('.visor-carga .barra span');
  const info = $('.visor-info');
  const etiqueta = $('.canal-activo');
  const zonaCanales = $('.canales');

  if (!pieza.modelo) {
    carga.querySelector('.barra').remove();
    carga.querySelector('.texto-carga').textContent = 'This piece has no 3D model';
    info.remove();
    $('.visor-pie').remove();
    return { visor: null };
  }

  let botones = [];
  const pintarCanales = (conEmision) => {
    zonaCanales.innerHTML = '';
    botones = CANALES.filter((c) => c.id !== 'emissive' || conEmision).map((c) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'pastilla'; b.textContent = c.nombre;
      b.setAttribute('aria-pressed', String(c.id === visor.canal));
      b.addEventListener('click', () => elegir(c.id));
      zonaCanales.appendChild(b);
      return { b, c };
    });
  };
  const elegir = (id) => {
    visor.ponerCanal(id);
    const c = CANALES.find((x) => x.id === id);
    etiqueta.textContent = c.nombre; info.textContent = c.info;
    botones.forEach(({ b, c: cc }) => b.setAttribute('aria-pressed', String(cc.id === id)));
  };

  const visor = new Visor(lienzo, {
    alProgreso: (p) => { barra.style.width = Math.round(p * 100) + '%'; },
    alCargar: (est) => {
      carga.classList.add('oculta');
      pintarCanales(est.emision);
      elegir(visor.canal);
      opciones.alCargar && opciones.alCargar(est);
    },
    alError: () => {
      carga.classList.remove('oculta');
      carga.querySelector('.texto-carga').textContent = 'The model could not be loaded';
    }
  });

  if (window.parent !== window) window.__visor = visor; // vista previa del panel

  // Calidad alta: solo si existe el archivo y estamos en un ordenador
  const calidad = $('.calidad');
  if (pieza.modeloHD && esOrdenador()) {
    calidad.hidden = false;
    calidad.querySelector('[data-calidad="normal"]').textContent = pieza.resolucion || '2K';
    calidad.querySelector('[data-calidad="alta"]').textContent = pieza.resolucionHD || '4K';
    const nota = $('.calidad-nota');
    calidad.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
      const alta = b.dataset.calidad === 'alta';
      calidad.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      nota.textContent = alta ? 'Loading high-res textures…' : 'Fast loading';
      carga.classList.remove('oculta'); barra.style.width = '0%';
      carga.querySelector('.texto-carga').textContent = alta ? 'Loading high-res textures…' : 'Loading model…';
      visor.cargar(alta ? pieza.modeloHD : pieza.modelo).then(() => {
        nota.textContent = alta ? 'High-res textures' : 'Fast loading';
      });
    }));
  }

  // Carga perezosa: el modelo se descarga cuando el visor se acerca a la pantalla
  const io = new IntersectionObserver(([e]) => {
    if (!e.isIntersecting) return;
    io.disconnect();
    visor.cargar(pieza.modelo);
  }, { rootMargin: '300px' });
  io.observe(lienzo);

  return { visor, elegir };
}
