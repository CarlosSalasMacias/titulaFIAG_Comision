import type { Documento, Parrafo } from './tipos';
import { contarPalabras, normalizar, similitud } from './texto';

export interface Titulo {
  parrafo: Parrafo;
  nivel: number;
  /** texto sin numeración ("1.2.") ni prefijo "Capítulo I" */
  limpio: string;
  /** profundidad de numeración (1, 2, 3, 4...) si el título está numerado (texto o numeración automática) */
  profundidad: number | null;
  esEtiquetaCapitulo: boolean;
  /** origen de la detección */
  origen: 'estilo' | 'esquema' | 'negrita';
}

export interface Estructura {
  titulos: Titulo[];
  /** índices [0, finPortada) */
  finPortada: number;
  portadaTexto: string;
}

export const RE_CAPTION = /^\s*(tabla|figura|ilustraci[oó]n|gr[aá]fico|gr[aá]fica|cuadro)\s+(\d+)/i;
const RE_ETIQ_CAP = /^\s*cap[ií]tulo\s+([ivxlc]+|\d+)\s*[.:\-–—]?\s*$/i;
const RE_PREF_CAP = /^\s*cap[ií]tulo\s+([ivxlc]+|\d+)(?:\s*[.:\-–—]\s*|\s+(?=\p{L}))/iu; // «Capítulo II» y salto de línea antes del nombre
const RE_NUM = /^\s*(\d+(?:\.\s?\d+)*)\.?\s+(?=\S)/; // tolera un espacio de más: «3. 5.»

/** «TOC Heading» / «Encabezado de TDC» / «TtuloTDC»: estilo del título de un índice. */
function esEstiloEncabezadoTDC(estiloNorm: string): boolean {
  return /^(toc heading|tdc heading|encabezado de (tdc|toc)|t[ií]?tulo ?tdc|ttulotdc)$/.test(estiloNorm);
}

export function esTOC(p: Parrafo): boolean {
  const e = normalizar(p.estiloNombre ?? '');
  if (esEstiloEncabezadoTDC(e)) return false; // el título del índice no es una entrada del índice
  if (/^(toc|tdc|contenido\b|indice\b|table of (figures|contents)|tabla de ilustraciones)/.test(e) || /^(toc|tdc)\s*\d/.test(e)) return true;
  if (p.campos.includes('PAGEREF')) return true;
  // El campo TOC suele empezar en el mismo párrafo que el título del índice («Índice de figuras», con estilo Título 1)
  if (p.campos.includes('TOC') && !/^(heading|titulo|encabezado)\s*\d$/.test(e)) return true;
  if (/\.{4,}\s*\d+\s*$/.test(p.texto) || /\t\s*[\divxlc]+\s*$/i.test(p.texto)) return true;
  return false;
}

/** ¿El texto (ya normalizado) coincide con alguno de los sinónimos (normalizados)? */
export function coincideSinonimo(textoNorm: string, sinonimosNorm: string[]): boolean {
  // Se ignora una aclaración final entre paréntesis: «Referencias (APA 7)»
  const t = textoNorm.replace(/[.:]+$/, '').replace(/\s*\([^)]*\)\s*$/, '').replace(/[.:]+$/, '').trim();
  if (!t) return false;
  for (const s of sinonimosNorm) {
    if (t === s) return true;
    const multi = s.includes(' ');
    if (multi && (t.startsWith(s + ' ') || t.includes(' ' + s + ' ') || t.endsWith(' ' + s))) return true;
    if (s.length >= 6 && similitud(t, s) >= 0.86) return true;
  }
  return false;
}

export function limpiarTitulo(texto: string): { limpio: string; profundidad: number | null; etiqueta: boolean } {
  let t = texto.replace(/\s+/g, ' ').trim();
  if (RE_ETIQ_CAP.test(t)) return { limpio: t, profundidad: null, etiqueta: true };
  t = t.replace(RE_PREF_CAP, '');
  const m = RE_NUM.exec(t);
  let prof: number | null = null;
  if (m) { prof = m[1].replace(/\s/g, '').split('.').length; t = t.slice(m[0].length); }
  return { limpio: t.trim(), profundidad: prof, etiqueta: false };
}

function nivelPorEstilo(p: Parrafo): number | null {
  const n = normalizar(p.estiloNombre ?? '');
  const m = /^(heading|titulo|encabezado)\s*(\d)$/.exec(n);
  return m ? parseInt(m[2], 10) : null;
}

function profundidadAuto(p: Parrafo): number | null {
  const num = p.numerado;
  if (!num || !num.texto || num.formato === 'bullet' || num.formato === 'none') return null;
  const n = (num.texto.match(/%\d/g) ?? []).length;
  return n > 0 ? Math.max(n, 1) : null;
}

function detectarTitulo(p: Parrafo, sinonimosConocidos: string[] = []): Titulo | null {
  if (p.enTabla) return null;
  const texto = p.texto.replace(/\s+/g, ' ').trim();
  if (!texto || texto.length > 160) return null;
  if (esTOC(p) || RE_CAPTION.test(texto)) return null;
  if (/\s=\s|[=×÷]/.test(texto) && !/^(heading|titulo|encabezado)\s*\d$/.test(normalizar(p.estiloNombre ?? ''))) return null; // ecuaciones
  const est = normalizar(p.estiloNombre ?? '');
  const { limpio, profundidad, etiqueta } = limpiarTitulo(texto);
  // Un párrafo corto cuyo texto es el nombre de una sección conocida («Índice de figuras») se
  // acepta como título aunque use el estilo «Título», «TOC Heading» u otro no reconocido.
  const esNombreDeSeccion = contarPalabras(texto) <= 8 && coincideSinonimo(normalizar(limpio), sinonimosConocidos);
  if (/^(title|titulo|subtitle|subtitulo|caption|leyenda)$/.test(est) && !esNombreDeSeccion) return null;

  let origen: Titulo['origen'] | null = null;
  const porEstilo = nivelPorEstilo(p);
  if (porEstilo !== null) origen = 'estilo';
  else if (p.nivelEsquema !== null) origen = 'esquema';
  else {
    const conTexto = p.runs.filter((r) => r.texto.trim());
    const todasNegrita = conTexto.length > 0 && conTexto.every((r) => r.negrita);
    const tam = Math.max(0, ...conTexto.map((r) => r.tamanoPt ?? 0));
    if (todasNegrita && tam >= 12 && contarPalabras(texto) <= 15 && !(p.numerado && p.numerado.formato === 'bullet')
      && (!/[.;,]$/.test(texto) || RE_NUM.test(texto) || etiqueta)) origen = 'negrita';
    else if (esNombreDeSeccion && (esEstiloEncabezadoTDC(est) || /^(title|titulo|subtitle|subtitulo)$/.test(est))) origen = 'estilo';
  }
  if (!origen) return null;

  const prof = profundidad ?? profundidadAuto(p);
  let nivel: number;
  if (prof !== null) nivel = prof;
  else if (porEstilo !== null) nivel = porEstilo;
  else if (p.nivelEsquema !== null) nivel = p.nivelEsquema + 1;
  else {
    const tam = Math.max(0, ...p.runs.map((r) => r.tamanoPt ?? 0));
    nivel = p.alineacion === 'center' || tam >= 13.5 ? 1 : 2;
  }
  return { parrafo: p, nivel, limpio, profundidad: prof, esEtiquetaCapitulo: etiqueta, origen };
}

/**
 * Detecta títulos y delimita la portada (todo lo anterior al primer título de sección conocido).
 * @param sinonimosConocidos sinónimos de todas las secciones de todos los perfiles (normalizados)
 */
export function segmentar(doc: Documento, sinonimosConocidos: string[]): Estructura {
  const titulos: Titulo[] = [];
  for (const p of doc.parrafos) {
    const t = detectarTitulo(p, sinonimosConocidos);
    if (t) titulos.push(t);
  }
  let finPortada = -1;
  for (const t of titulos) {
    if (!t.esEtiquetaCapitulo && coincideSinonimo(normalizar(t.limpio), sinonimosConocidos)) { finPortada = t.parrafo.idx; break; }
  }
  if (finPortada < 0) {
    // sin título conocido: portada = hasta el primer salto de página o de sección (máx. 40 párrafos)
    const noVacios = doc.parrafos.filter((p) => !p.enTabla);
    finPortada = Math.min(40, noVacios.length);
    for (const p of doc.parrafos) {
      if (p.enTabla) continue;
      if (p.contieneSaltoPagina || doc.secciones.some((s) => s.ultimoParrafo === p.idx)) { finPortada = p.idx + 1; break; }
    }
  }
  const portadaTexto = doc.parrafos.filter((p) => p.idx < finPortada).map((p) => p.texto).join('\n');
  return { titulos, finPortada, portadaTexto };
}

/** Párrafos del contenido de un título: hasta el siguiente título de nivel menor o igual. */
export function contenidoDe(doc: Documento, est: Estructura, t: Titulo): Parrafo[] {
  const i = est.titulos.indexOf(t);
  let fin = doc.parrafos.length;
  for (let j = i + 1; j < est.titulos.length; j++) {
    const s = est.titulos[j];
    if (s.nivel <= t.nivel) { fin = s.parrafo.idx; break; }
  }
  return doc.parrafos.slice(t.parrafo.idx + 1, fin);
}
