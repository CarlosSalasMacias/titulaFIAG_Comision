import { atrib, atribNum, booleano, hijo, hijos, parsearXml } from './xml';

/** Propiedades de párrafo (valores crudos, en twips donde corresponda). */
export interface PPr {
  jc?: string;
  before?: number; after?: number; line?: number; lineRule?: string;
  beforeAutospacing?: boolean; afterAutospacing?: boolean;
  left?: number; firstLine?: number; hanging?: number;
  outlineLvl?: number;
  pageBreakBefore?: boolean;
  numId?: number; ilvl?: number;
}

export interface RPr {
  fuente?: string; fuenteTema?: string; sz?: number;
  b?: boolean; i?: boolean; caps?: boolean; smallCaps?: boolean;
}

export interface EstiloDef {
  id: string; nombre: string; tipo: string; basedOn: string | null; esDefecto: boolean;
  pPr: PPr; rPr: RPr;
}

export interface Estilos {
  defPPr: PPr; defRPr: RPr;
  porId: Map<string, EstiloDef>;
  defectoParrafo: string | null;
  temaFuentes: { menor: string | null; mayor: string | null };
}

export function leerPPr(el: Element | null): PPr {
  const r: PPr = {};
  if (!el) return r;
  const jc = hijo(el, 'jc'); if (jc) r.jc = atrib(jc, 'val') ?? undefined;
  const sp = hijo(el, 'spacing');
  if (sp) {
    const be = atribNum(sp, 'before'); if (be !== null) r.before = be;
    const af = atribNum(sp, 'after'); if (af !== null) r.after = af;
    const li = atribNum(sp, 'line'); if (li !== null) r.line = li;
    const lr = atrib(sp, 'lineRule'); if (lr) r.lineRule = lr;
    const ba = atrib(sp, 'beforeAutospacing'); if (ba !== null) r.beforeAutospacing = ba === '1' || ba === 'true';
    const aa = atrib(sp, 'afterAutospacing'); if (aa !== null) r.afterAutospacing = aa === '1' || aa === 'true';
  }
  const ind = hijo(el, 'ind');
  if (ind) {
    const l = atribNum(ind, 'left') ?? atribNum(ind, 'start'); if (l !== null) r.left = l;
    const fl = atribNum(ind, 'firstLine'); if (fl !== null) r.firstLine = fl;
    const h = atribNum(ind, 'hanging'); if (h !== null) r.hanging = h;
  }
  const ol = hijo(el, 'outlineLvl'); if (ol) { const v = atribNum(ol, 'val'); if (v !== null) r.outlineLvl = v; }
  const pb = hijo(el, 'pageBreakBefore'); if (pb) r.pageBreakBefore = booleano(pb);
  const np = hijo(el, 'numPr');
  if (np) {
    const id = atribNum(hijo(np, 'numId'), 'val'); if (id !== null) r.numId = id;
    const il = atribNum(hijo(np, 'ilvl'), 'val'); if (il !== null) r.ilvl = il;
  }
  return r;
}

export function leerRPr(el: Element | null): RPr {
  const r: RPr = {};
  if (!el) return r;
  const rf = hijo(el, 'rFonts');
  if (rf) {
    const f = atrib(rf, 'ascii') ?? atrib(rf, 'hAnsi');
    if (f) r.fuente = f;
    else {
      const t = atrib(rf, 'asciiTheme') ?? atrib(rf, 'hAnsiTheme');
      if (t) r.fuenteTema = t;
    }
  }
  const sz = hijo(el, 'sz'); if (sz) { const v = atribNum(sz, 'val'); if (v !== null) r.sz = v / 2; }
  const b = hijo(el, 'b'); if (b) r.b = booleano(b);
  const i = hijo(el, 'i'); if (i) r.i = booleano(i);
  const c = hijo(el, 'caps'); if (c) r.caps = booleano(c);
  const sc = hijo(el, 'smallCaps'); if (sc) r.smallCaps = booleano(sc);
  return r;
}

/** Combina propiedades: lo definido en `sobre` reemplaza a `base`, atributo por atributo. */
export function mezclar<T extends object>(base: T, sobre: T): T {
  const r: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const [k, v] of Object.entries(sobre as Record<string, unknown>)) if (v !== undefined) r[k] = v;
  return r as T;
}

export function leerEstilos(xml: string | null, temaXml: string | null): Estilos {
  const est: Estilos = {
    defPPr: {}, defRPr: {}, porId: new Map(), defectoParrafo: null,
    temaFuentes: { menor: null, mayor: null },
  };
  if (temaXml) {
    const t = parsearXml(temaXml);
    const buscar = (nombre: string): string | null => {
      const els = t.getElementsByTagName('a:' + nombre);
      if (!els.length) return null;
      const lat = hijo(els[0] as Element, 'latin');
      return lat ? lat.getAttribute('typeface') : null;
    };
    est.temaFuentes = { menor: buscar('minorFont'), mayor: buscar('majorFont') };
  }
  if (!xml) return est;
  const doc = parsearXml(xml);
  const raiz = doc.documentElement;
  const dd = hijo(raiz, 'docDefaults');
  if (dd) {
    est.defRPr = leerRPr(hijo(hijo(dd, 'rPrDefault'), 'rPr'));
    est.defPPr = leerPPr(hijo(hijo(dd, 'pPrDefault'), 'pPr'));
  }
  for (const s of hijos(raiz, 'style')) {
    const id = atrib(s, 'styleId');
    if (!id) continue;
    const def: EstiloDef = {
      id,
      nombre: atrib(hijo(s, 'name'), 'val') ?? id,
      tipo: atrib(s, 'type') ?? 'paragraph',
      basedOn: atrib(hijo(s, 'basedOn'), 'val'),
      esDefecto: atrib(s, 'default') === '1' || atrib(s, 'default') === 'true',
      pPr: leerPPr(hijo(s, 'pPr')),
      rPr: leerRPr(hijo(s, 'rPr')),
    };
    est.porId.set(id, def);
    if (def.tipo === 'paragraph' && def.esDefecto) est.defectoParrafo = id;
  }
  return est;
}

/** Cadena de estilos desde el más base hasta el estilo dado (con protección contra ciclos). */
export function cadenaEstilo(est: Estilos, id: string | null): EstiloDef[] {
  const cadena: EstiloDef[] = [];
  const vistos = new Set<string>();
  let cur = id;
  while (cur && !vistos.has(cur)) {
    vistos.add(cur);
    const d = est.porId.get(cur);
    if (!d) break;
    cadena.unshift(d);
    cur = d.basedOn;
  }
  return cadena;
}

export function resolverFuente(est: Estilos, r: RPr): string | null {
  if (r.fuente) return r.fuente;
  if (r.fuenteTema) return /major/i.test(r.fuenteTema) ? est.temaFuentes.mayor : est.temaFuentes.menor;
  return null;
}

// ---------------- Numeración ----------------

export interface NivelNum { formato: string | null; texto: string | null; pPr: PPr; pStyle: string | null }
export interface Numeracion {
  numAAbstracto: Map<number, number>;
  abstractos: Map<number, Map<number, NivelNum>>;
}

export function leerNumeracion(xml: string | null): Numeracion {
  const n: Numeracion = { numAAbstracto: new Map(), abstractos: new Map() };
  if (!xml) return n;
  const raiz = parsearXml(xml).documentElement;
  for (const a of hijos(raiz, 'abstractNum')) {
    const id = atribNum(a, 'abstractNumId');
    if (id === null) continue;
    const niveles = new Map<number, NivelNum>();
    for (const l of hijos(a, 'lvl')) {
      const il = atribNum(l, 'ilvl') ?? 0;
      niveles.set(il, {
        formato: atrib(hijo(l, 'numFmt'), 'val'),
        texto: atrib(hijo(l, 'lvlText'), 'val'),
        pPr: leerPPr(hijo(l, 'pPr')),
        pStyle: atrib(hijo(l, 'pStyle'), 'val'),
      });
    }
    n.abstractos.set(id, niveles);
  }
  for (const nu of hijos(raiz, 'num')) {
    const id = atribNum(nu, 'numId');
    const a = atribNum(hijo(nu, 'abstractNumId'), 'val');
    if (id !== null && a !== null) n.numAAbstracto.set(id, a);
  }
  return n;
}

export function nivelNumeracion(num: Numeracion, numId: number, ilvl: number): NivelNum | null {
  const a = num.numAAbstracto.get(numId);
  if (a === undefined) return null;
  return num.abstractos.get(a)?.get(ilvl) ?? null;
}
