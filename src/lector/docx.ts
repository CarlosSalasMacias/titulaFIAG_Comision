import JSZip from 'jszip';
import {
  cadenaEstilo, leerEstilos, leerNumeracion, leerPPr, leerRPr, mezclar, nivelNumeracion, resolverFuente,
  type Estilos, type Numeracion, type PPr, type RPr,
} from './estilos';
import type { Alineacion, Documento, Elemento, FooterInfo, Parrafo, RunInfo, SectPr, Tabla } from './tipos';
import { atrib, atribNum, booleano, descendientes, hijo, hijos, parsearXml, twipsACm } from './xml';

interface Contexto {
  est: Estilos;
  num: Numeracion;
  campos: string[];
}

/** Mezcla de RPr: una fuente explícita anula la fuente de tema heredada y viceversa. */
function mezclarRPr(base: RPr, sobre: RPr): RPr {
  const r = mezclar(base, sobre);
  if (sobre.fuente) delete r.fuenteTema;
  else if (sobre.fuenteTema) delete r.fuente;
  return r;
}

const ALINEACIONES: Record<string, Alineacion> = {
  left: 'left', start: 'left', center: 'center', right: 'right', end: 'right', both: 'both',
};

function recolectarRuns(nodo: Element, salida: Element[], ctx: Contexto): void {
  for (const h of hijos(nodo)) {
    const n = h.localName;
    if (n === 'r') salida.push(h);
    else if (n === 'fldSimple') {
      const instr = atrib(h, 'instr');
      if (instr) ctx.campos.push(instr.trim().split(/\s+/)[0].toUpperCase());
      recolectarRuns(h, salida, ctx);
    } else if (['hyperlink', 'smartTag', 'ins', 'sdt', 'sdtContent', 'customXml', 'moveTo'].includes(n)) {
      recolectarRuns(h, salida, ctx);
    }
  }
}

export function construirParrafo(p: Element, ctx: Contexto, idx: number, posElemento: number, enTabla: boolean): Parrafo {
  const { est, num } = ctx;
  const ppDirecto = leerPPr(hijo(p, 'pPr'));
  const pStyleId = atrib(hijo(hijo(p, 'pPr'), 'pStyle'), 'val');
  const estiloId = pStyleId ?? est.defectoParrafo;
  const cadena = cadenaEstilo(est, estiloId);

  // pPr efectivo: docDefaults -> estilos -> numeración -> directo
  let pp: PPr = { ...est.defPPr };
  let rpEstilo: RPr = { ...est.defRPr };
  for (const e of cadena) { pp = mezclar(pp, e.pPr); rpEstilo = mezclarRPr(rpEstilo, e.rPr); }
  const ppConNum = mezclar(pp, ppDirecto);
  let numerado: Parrafo['numerado'] = null;
  if (ppConNum.numId && ppConNum.numId > 0) {
    let il = ppConNum.ilvl;
    if (il === undefined) {
      // nivel enlazado al estilo mediante w:pStyle dentro de la definición de numeración
      const a = num.numAAbstracto.get(ppConNum.numId);
      const niveles = a !== undefined ? num.abstractos.get(a) : undefined;
      il = 0;
      if (niveles && estiloId) for (const [k, v] of niveles) if (v.pStyle === estiloId) il = k;
    }
    const nivel = nivelNumeracion(num, ppConNum.numId, il);
    if (nivel) {
      numerado = { numId: ppConNum.numId, nivel: il, formato: nivel.formato, texto: nivel.texto };
      pp = mezclar(pp, nivel.pPr);
    } else numerado = { numId: ppConNum.numId, nivel: il, formato: null, texto: null };
  }
  pp = mezclar(pp, ppDirecto);

  // Runs
  const nodosRun: Element[] = [];
  recolectarRuns(p, nodosRun, ctx);
  const campos: string[] = [];
  const runs: RunInfo[] = [];
  let texto = '';
  let tieneImagen = false;
  let contieneSaltoPagina = false;
  let paginaRenderizadaAlInicio = false;
  const ctxLocal: Contexto = { ...ctx, campos };
  // (fldSimple ya registró en ctx.campos del párrafo)
  void ctxLocal;

  for (const r of nodosRun) {
    const rPrDirecto = leerRPr(hijo(r, 'rPr'));
    const rStyleId = atrib(hijo(hijo(r, 'rPr'), 'rStyle'), 'val');
    let rp = rpEstilo;
    for (const e of cadenaEstilo(est, rStyleId)) rp = mezclarRPr(rp, e.rPr);
    rp = mezclarRPr(rp, rPrDirecto);
    let t = '';
    for (const c of hijos(r)) {
      switch (c.localName) {
        case 't': t += c.textContent ?? ''; break;
        case 'tab': t += '\t'; break;
        case 'ptab': t += '\t'; if (atrib(c, 'alignment') === 'right') campos.push('PTAB_RIGHT'); break;
        case 'br': if (atrib(c, 'type') === 'page') contieneSaltoPagina = true; else t += '\n'; break;
        case 'cr': t += '\n'; break;
        case 'lastRenderedPageBreak': if (!texto && !t) paginaRenderizadaAlInicio = true; break;
        case 'noBreakHyphen': t += '-'; break;
        case 'drawing': case 'pict': case 'object': tieneImagen = true; break;
        case 'AlternateContent': if (descendientes(c, 'drawing').length || descendientes(c, 'pict').length) tieneImagen = true; break;
        case 'instrText': {
          const ins = (c.textContent ?? '').trim();
          if (ins) campos.push(ins.split(/\s+/)[0].toUpperCase());
          break;
        }
        default: break;
      }
    }
    if (t === '') continue;
    runs.push({
      texto: t,
      fuente: resolverFuente(est, rp),
      tamanoPt: rp.sz ?? null,
      negrita: rp.b === true,
      cursiva: rp.i === true,
      mayusculas: rp.caps === true,
    });
    texto += t;
  }
  // campos de fldSimple registrados en ctx.campos durante la recolección
  if (ctx.campos.length) { campos.push(...ctx.campos); ctx.campos.length = 0; }

  const lineRule = pp.lineRule ?? 'auto';
  let interlineado: number | null = null;
  let interlineadoPt: number | null = null;
  if (pp.line === undefined) interlineado = 1;
  else if (lineRule === 'auto') interlineado = pp.line / 240;
  else interlineadoPt = pp.line / 20;

  return {
    idx, posElemento, texto, runs,
    estiloId: pStyleId ?? null,
    estiloNombre: estiloId ? est.porId.get(estiloId)?.nombre ?? estiloId : null,
    alineacion: ALINEACIONES[pp.jc ?? 'left'] ?? 'otra',
    interlineado, interlineadoPt, interlineadoRegla: pp.line === undefined ? null : lineRule,
    antesPt: pp.beforeAutospacing ? 14 : (pp.before ?? 0) / 20,
    despuesPt: pp.afterAutospacing ? 14 : (pp.after ?? 0) / 20,
    sangriaPrimeraLineaCm: twipsACm(pp.firstLine ?? 0),
    sangriaIzquierdaCm: twipsACm(pp.left ?? 0),
    sangriaFrancesaCm: twipsACm(pp.hanging ?? 0),
    nivelEsquema: pp.outlineLvl !== undefined && pp.outlineLvl < 9 ? pp.outlineLvl : null,
    numerado,
    saltoPaginaAntes: pp.pageBreakBefore === true,
    contieneSaltoPagina,
    paginaRenderizadaAlInicio,
    tieneImagen,
    campos,
    enTabla,
  };
}

function leerFooter(xml: string, ctx: Contexto): FooterInfo {
  const raiz = parsearXml(xml).documentElement;
  const ps = descendientes(raiz, 'p');
  let tieneCampoPagina = false;
  let alineacion: Alineacion | null = null;
  let tabulaciones = 0;
  const textos: string[] = [];
  ps.forEach((p, i) => {
    const par = construirParrafo(p, ctx, i, i, false);
    textos.push(par.texto);
    const conPagina = par.campos.some((c) => c === 'PAGE');
    if (conPagina) {
      tieneCampoPagina = true;
      alineacion = par.alineacion;
      tabulaciones = par.texto.split('\t').length - 1 + (par.campos.includes('PTAB_RIGHT') ? 1 : 0);
    }
  });
  return { tieneCampoPagina, alineacion, texto: textos.join(' ').trim(), tabulaciones };
}

function leerSectPr(
  el: Element, ultimoParrafo: number, rels: Map<string, string>, footersXml: Map<string, string>, ctx: Contexto,
): SectPr {
  const sz = hijo(el, 'pgSz');
  const mar = hijo(el, 'pgMar');
  const cm = (v: number | null): number | null => (v === null ? null : twipsACm(v));
  const nt = hijo(el, 'pgNumType');
  const footers: SectPr['footers'] = { default: null, first: null, even: null };
  for (const fr of hijos(el, 'footerReference')) {
    const tipo = atrib(fr, 'type') as 'default' | 'first' | 'even' | null;
    const rid = fr.getAttribute('r:id');
    const target = rid ? rels.get(rid) : undefined;
    const xml = target ? footersXml.get(target) : undefined;
    if (tipo && xml) footers[tipo] = leerFooter(xml, ctx);
  }
  return {
    anchoCm: cm(atribNum(sz, 'w')), altoCm: cm(atribNum(sz, 'h')),
    margenes: {
      sup: cm(atribNum(mar, 'top')), inf: cm(atribNum(mar, 'bottom')),
      izq: cm(atribNum(mar, 'left')), der: cm(atribNum(mar, 'right')),
    },
    titlePg: hijo(el, 'titlePg') ? booleano(hijo(el, 'titlePg')) === true : false,
    numFmt: atrib(nt, 'fmt'),
    numInicio: atribNum(nt, 'start'),
    tipo: atrib(hijo(el, 'type'), 'val') ?? 'nextPage',
    footers,
    ultimoParrafo,
  };
}

export async function leerDocx(datos: ArrayBuffer | Uint8Array, nombreArchivo = 'documento.docx'): Promise<Documento> {
  const zip = await JSZip.loadAsync(datos);
  const leer = async (ruta: string): Promise<string | null> => {
    const f = zip.file(ruta);
    return f ? f.async('string') : null;
  };
  const docXml = await leer('word/document.xml');
  if (!docXml) throw new Error('El archivo no parece un .docx válido (falta word/document.xml).');

  const est = leerEstilos(await leer('word/styles.xml'), await leer('word/theme/theme1.xml'));
  const num = leerNumeracion(await leer('word/numbering.xml'));
  const ctx: Contexto = { est, num, campos: [] };

  // Relaciones y pies de página
  const rels = new Map<string, string>();
  const relXml = await leer('word/_rels/document.xml.rels');
  if (relXml) {
    for (const r of descendientes(parsearXml(relXml).documentElement, 'Relationship')) {
      const id = r.getAttribute('Id'); const t = r.getAttribute('Target');
      if (id && t) rels.set(id, t.replace(/^\/?(word\/)?/, ''));
    }
  }
  const footersXml = new Map<string, string>();
  for (const nombre of Object.keys(zip.files)) {
    const m = /^word\/(footer\d*\.xml)$/.exec(nombre);
    if (m) footersXml.set(m[1], (await leer(nombre)) ?? '');
  }

  let paginasApp: number | null = null;
  const app = await leer('docProps/app.xml');
  if (app) {
    const m = /<Pages>\s*(\d+)\s*<\/Pages>/.exec(app);
    if (m) paginasApp = parseInt(m[1], 10);
    if (paginasApp === 0) paginasApp = null;
  }

  const raiz = parsearXml(docXml).documentElement;
  const cuerpo = hijo(raiz, 'body');
  if (!cuerpo) throw new Error('El documento no tiene cuerpo (w:body).');

  const parrafos: Parrafo[] = [];
  const elementos: Elemento[] = [];
  const sectPrsEl: { el: Element; ultimo: number }[] = [];
  let tieneTOC = false;

  const agregarPar = (p: Element, enTabla: boolean, enElementos: boolean): void => {
    const par = construirParrafo(p, ctx, parrafos.length, elementos.length, enTabla);
    parrafos.push(par);
    if (par.campos.some((c) => c === 'TOC')) tieneTOC = true;
    if (enElementos) elementos.push({ tipo: 'p', p: par });
    const sp = hijo(hijo(p, 'pPr'), 'sectPr');
    if (sp) sectPrsEl.push({ el: sp, ultimo: par.idx });
  };

  const recorrer = (nodo: Element): void => {
    for (const h of hijos(nodo)) {
      switch (h.localName) {
        case 'p': agregarPar(h, false, true); break;
        case 'tbl': {
          const pos = elementos.length;
          const filas = hijos(h, 'tr').length;
          const ps = descendientes(h, 'p');
          const inicio = parrafos.length;
          for (const p of ps) agregarPar(p, true, false);
          const texto = parrafos.slice(inicio).map((x) => x.texto).join(' ');
          const t: Tabla = { posElemento: pos, filas, texto };
          elementos.push({ tipo: 'tbl', t });
          break;
        }
        case 'sdt': { const c = hijo(h, 'sdtContent'); if (c) recorrer(c); break; }
        default: break;
      }
    }
  };
  recorrer(cuerpo);

  const secciones: SectPr[] = sectPrsEl.map((s) => leerSectPr(s.el, s.ultimo, rels, footersXml, ctx));
  const sectFinal = hijo(cuerpo, 'sectPr');
  if (sectFinal) secciones.push(leerSectPr(sectFinal, Math.max(0, parrafos.length - 1), rels, footersXml, ctx));
  // Herencia de pies de página entre secciones
  for (let i = 1; i < secciones.length; i++) {
    for (const k of ['default', 'first', 'even'] as const) {
      if (!secciones[i].footers[k] && secciones[i - 1].footers[k]) secciones[i].footers[k] = secciones[i - 1].footers[k];
    }
  }

  const advertencias: string[] = [];
  if (!est.porId.size) advertencias.push('El documento no tiene styles.xml; se evaluó solo con el formato directo.');
  return { nombreArchivo, parrafos, elementos, secciones, paginasApp, tieneTOC, advertencias };
}
