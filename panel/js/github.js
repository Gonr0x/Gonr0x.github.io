/* Conexión con GitHub. Todo lo que se publica va en un único commit:
   si algo falla antes del último paso, la web no cambia. */
const API = 'https://api.github.com';
const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));

export class ErrorGitHub extends Error {
  constructor(mensaje, estado, tipo) { super(mensaje); this.estado = estado; this.tipo = tipo; }
}

export function aBase64(blob) {
  return new Promise((ok, mal) => {
    const l = new FileReader();
    l.onload = () => ok(String(l.result).split(',')[1] || '');
    l.onerror = () => mal(new Error('No se pudo leer el archivo.'));
    l.readAsDataURL(blob);
  });
}

export class GitHub {
  constructor({ usuario, repo, clave }) {
    this.usuario = usuario; this.repo = repo; this.clave = clave; this.rama = 'main';
    this.raiz = `/repos/${encodeURIComponent(usuario)}/${encodeURIComponent(repo)}`;
  }

  async pedir(ruta, { metodo = 'GET', cuerpo, crudo = false, admite = [], alEsperar } = {}) {
    const url = API + (ruta.startsWith('/repos') || ruta.startsWith('/user') ? ruta : this.raiz + ruta);
    for (let intento = 0; ; intento++) {
      let r;
      try {
        r = await fetch(url, {
          method: metodo, cache: 'no-store',
          headers: { Accept: crudo ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', Authorization: 'Bearer ' + this.clave, 'X-GitHub-Api-Version': '2022-11-28' },
          body: cuerpo ? JSON.stringify(cuerpo) : undefined
        });
      } catch {
        if (intento < 2) { await esperar(1500 * (intento + 1)); continue; }
        throw new ErrorGitHub('No hay conexión con GitHub. Comprueba internet y vuelve a intentarlo.', 0, 'red');
      }
      if (r.ok) return crudo ? r.text() : r.status === 204 ? null : r.json();
      if (admite.includes(r.status)) return null;
      let msg = '';
      try { msg = (await r.json()).message || ''; } catch { /* sin cuerpo */ }
      const limite = r.status === 429 || (r.status === 403 && /rate limit|abuse/i.test(msg));
      if (limite && intento < 5) {
        const s = Math.min(Number(r.headers.get('retry-after')) || 60, 120);
        alEsperar?.(s);
        await esperar(s * 1000);
        continue;
      }
      if (r.status >= 500 && intento < 3) { await esperar(2000 * (intento + 1)); continue; }
      if (r.status === 401) throw new ErrorGitHub('La clave no es válida o ha caducado. Crea una nueva y vuelve a conectarte.', 401, 'clave');
      if (limite) throw new ErrorGitHub('GitHub ha limitado las subidas durante un rato. Espera unos minutos y reintenta.', r.status, 'limite');
      if (r.status === 403) throw new ErrorGitHub('La clave no tiene permiso de escritura en este repositorio. Revisa que tenga “Contents: Read and write”.', 403, 'permiso');
      if (r.status === 404) throw new ErrorGitHub('No se encuentra el repositorio, o la clave no tiene acceso a él. Revisa el usuario, el nombre y los permisos.', 404, 'repo');
      throw new ErrorGitHub(`GitHub ha respondido con un error (${r.status}). ${msg}`, r.status, 'otro');
    }
  }

  /** Comprueba repositorio y permiso de escritura. Devuelve { vacio } */
  async comprobar() {
    const repo = await this.pedir('');
    this.rama = repo.default_branch || 'main';
    this.privado = repo.private;
    const ref = await this.pedir('/git/ref/heads/' + this.rama, { admite: [404, 409] });
    if (!ref) return { vacio: true };
    await this.pedir('/git/blobs', { metodo: 'POST', cuerpo: { content: 'prueba', encoding: 'utf-8' } });
    return { vacio: false };
  }

  /** Estado actual: commit, árbol y Map ruta → {sha, size} */
  async estado(commit) {
    if (!commit) commit = (await this.pedir('/git/ref/heads/' + this.rama)).object.sha;
    const c = await this.pedir('/git/commits/' + commit);
    const a = await this.pedir('/git/trees/' + c.tree.sha + '?recursive=1');
    return { commit, arbol: c.tree.sha, archivos: new Map(a.tree.filter((x) => x.type === 'blob').map((x) => [x.path, { sha: x.sha, size: x.size || 0 }])) };
  }

  texto(sha) { return this.pedir('/git/blobs/' + sha, { crudo: true }); }

  async archivo(sha) {
    const r = await this.pedir('/git/blobs/' + sha);
    const bin = atob(r.content.replace(/\s/g, ''));
    const b = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
    return new Blob([b]);
  }

  /** Primer commit de un repositorio vacío */
  iniciar() {
    return this.pedir('/contents/.nojekyll', { metodo: 'PUT', cuerpo: { message: 'Repositorio preparado', content: 'Cg==' } });
  }

  /**
   * cambios: [{ ruta, texto } | { ruta, blob } | { ruta, sha } | { ruta, borrar: true }]
   * subidos: Map ruta → sha con lo que ya se subió en un intento anterior
   */
  async publicar({ base, cambios, mensaje, subidos = new Map(), alProgreso, alEsperar }) {
    const conBlob = cambios.filter((c) => c.blob && !subidos.has(c.ruta));
    const total = conBlob.reduce((s, c) => s + c.blob.size, 0) || 1;
    let hecho = 0, n = 0;
    for (const c of conBlob) {
      alProgreso?.({ parte: hecho / total, archivo: c.ruta, n: ++n, de: conBlob.length });
      const r = await this.pedir('/git/blobs', { metodo: 'POST', cuerpo: { content: await aBase64(c.blob), encoding: 'base64' }, alEsperar });
      subidos.set(c.ruta, r.sha);
      hecho += c.blob.size;
    }
    alProgreso?.({ parte: 1, archivo: '', n, de: conBlob.length });
    const tree = cambios.map((c) => {
      const e = { path: c.ruta, mode: '100644', type: 'blob' };
      if (c.borrar) e.sha = null;
      else if (c.texto !== undefined) e.content = c.texto;
      else e.sha = c.sha || subidos.get(c.ruta);
      return e;
    });
    const arbol = await this.pedir('/git/trees', { metodo: 'POST', cuerpo: { base_tree: base.arbol, tree } });
    const commit = await this.pedir('/git/commits', { metodo: 'POST', cuerpo: { message: mensaje, tree: arbol.sha, parents: [base.commit] } });
    try {
      await this.pedir('/git/refs/heads/' + this.rama, { metodo: 'PATCH', cuerpo: { sha: commit.sha, force: false } });
    } catch (e) {
      if (e.estado === 422 || e.estado === 409) throw new ErrorGitHub('La web ha cambiado desde otro sitio mientras publicabas.', e.estado, 'conflicto');
      throw e;
    }
    return commit.sha;
  }

  historial() { return this.pedir(`/commits?sha=${encodeURIComponent(this.rama)}&per_page=40`); }
}
