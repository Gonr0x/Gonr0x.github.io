/* Piezas de interfaz reutilizables */
export function el(tag, at = {}, ...hijos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(at)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k === 'value' || k === 'checked') e[k] = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const h of hijos.flat(3)) if (h !== null && h !== undefined && h !== false) e.append(h);
  return e;
}
export const boton = (texto, onclick, clase = '', extra = {}) => el('button', { type: 'button', class: clase, onclick, text: texto, ...extra });

export function avisar(texto, mal = false) {
  const d = el('div', { class: mal ? 'mal' : '', text: texto });
  document.getElementById('avisos').append(d);
  setTimeout(() => d.remove(), mal ? 9000 : 4500);
}

/** Ventana con opciones. Devuelve el valor elegido, o null si se cierra. */
export function preguntar({ titulo, cuerpo = [], opciones = [['Cancelar', null], ['Aceptar', true, 'primario']] }) {
  return new Promise((ok) => {
    const d = el('dialog', { 'aria-label': titulo });
    let valor = null;
    d.append(el('form', { method: 'dialog', class: 'pila', onsubmit: (e) => { e.preventDefault(); d.querySelector('.primario')?.click(); } },
      el('h2', { text: titulo }), ...[cuerpo].flat().map((c) => typeof c === 'string' ? el('p', { text: c }) : c),
      el('div', { class: 'fila' }, opciones.map(([t, v, c]) => boton(t, () => {
        const r = typeof v === 'function' ? v() : v;
        if (r === undefined) return;
        valor = r; d.close();
      }, c || '')))));
    d.addEventListener('close', () => { d.remove(); ok(valor); });
    document.body.append(d); d.showModal();
  });
}

let nLista = 0;
/** Campo de formulario enlazado a obj[clave] */
export function campo({ etiqueta, obj, clave, tipo = 'text', nota, sugerencias, ancho, valida, alCambiar, contador, pista }) {
  const error = el('span', { class: 'error', hidden: true });
  const cont = contador ? el('span', { class: 'nota' }) : null;
  const caja = el('label', { class: 'campo' + (ancho ? ' ancho' : '') }, el('span', { text: etiqueta }));
  const at = { value: obj[clave] ?? '', placeholder: pista || null };
  let id;
  if (sugerencias?.length) { id = 'sug' + ++nLista; at.list = id; }
  const e = tipo === 'area' ? el('textarea', at) : el('input', { type: tipo, autocomplete: 'off', ...at });
  const revisar = () => {
    const m = valida?.(e.value.trim()) || '';
    error.textContent = m; error.hidden = !m; caja.classList.toggle('mal', !!m);
    if (cont) cont.textContent = e.value.length + ' caracteres';
  };
  e.addEventListener('input', () => { obj[clave] = e.value; revisar(); alCambiar?.(e.value); });
  caja.append(e);
  if (id) caja.append(el('datalist', { id }, sugerencias.map((s) => el('option', { value: s }))));
  if (nota) caja.append(el('span', { class: 'nota', text: nota }));
  if (cont) caja.append(cont);
  caja.append(error); revisar();
  return caja;
}
export const casilla = (etiqueta, valor, alCambiar) => el('label', { class: 'marca' }, el('input', { type: 'checkbox', checked: !!valor, onchange: (e) => alCambiar(e.target.checked) }), etiqueta);

/** Botones de subir, bajar y borrar para una lista */
export function mover(lista, i, nombre, alCambiar) {
  const ir = (d) => { const [x] = lista.splice(i, 1); lista.splice(i + d, 0, x); alCambiar(); };
  return [
    boton('↑', () => ir(-1), 'icono', { 'aria-label': 'Subir ' + nombre, disabled: i === 0 }),
    boton('↓', () => ir(1), 'icono', { 'aria-label': 'Bajar ' + nombre, disabled: i === lista.length - 1 })
  ];
}
export function editorLista({ lista, nuevo, anadir, nombre, pintar, alCambiar }) {
  const raiz = el('div', { class: 'pila' });
  const dibujar = () => {
    const cambio = () => { alCambiar(); dibujar(); };
    raiz.replaceChildren(
      el('ul', { class: 'lista' }, lista.map((x, i) => el('li', { class: 'elemento' }, pintar(x, i, cambio),
        el('div', { class: 'fila' }, mover(lista, i, nombre(x, i), cambio),
          boton('✕', () => { lista.splice(i, 1); cambio(); }, 'icono peligro', { 'aria-label': 'Quitar ' + nombre(x, i) }))))),
      el('div', {}, boton('+ ' + anadir, () => { lista.push(nuevo()); cambio(); raiz.querySelector('.lista > li:last-child input')?.focus(); })));
  };
  dibujar();
  return raiz;
}

/** Zona para arrastrar o elegir archivos */
export function zona({ texto, acepta, varios, alRecibir }) {
  const entrada = el('input', { type: 'file', accept: acepta, multiple: varios, hidden: true });
  const error = el('p', { class: 'error', role: 'alert', hidden: true });
  const b = boton(texto, () => entrada.click(), 'zona');
  const recibir = async (fs) => {
    if (!fs.length || b.disabled) return;
    error.hidden = true; b.disabled = true; b.textContent = 'Preparando…';
    try { await alRecibir(varios ? fs : fs[0], (t) => { b.textContent = t; }); }
    catch (e) { console.error(e); error.textContent = e.message; error.hidden = false; }
    b.disabled = false; b.textContent = texto; entrada.value = '';
  };
  entrada.addEventListener('change', () => recibir([...entrada.files]));
  b.addEventListener('dragover', (e) => { e.preventDefault(); b.classList.add('encima'); });
  b.addEventListener('dragleave', () => b.classList.remove('encima'));
  b.addEventListener('drop', (e) => { e.preventDefault(); b.classList.remove('encima'); recibir([...e.dataTransfer.files]); });
  return el('div', { class: 'pila', style: 'gap:8px' }, b, entrada, error);
}
export const mb = (n) => n >= 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
