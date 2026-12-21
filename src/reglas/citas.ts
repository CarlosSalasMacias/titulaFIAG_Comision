import { normalizar } from '../lector/texto';

export interface Cita {
  /** primer autor normalizado (sin tildes, minúsculas) */
  clave: string;
  /** año como texto: "2020", "s.f.", "en prensa" */
  anio: string;
  sufijo: string;
  original: string;
  /** sigla del autor corporativo en la cita: «[FAO]» o una cita que empieza por sigla («FAO, 2006») */
  sigla?: string;
  /** otros autores de una cita narrativa con lista («En Ecuador, Pérez y López (2020)»): se usan si el primero no coincide */
  otros?: string[];
}

export interface EntradaRef {
  texto: string;
  /** texto previo al año, normalizado (autores) */
  autoresNorm: string;
  anio: string | null;
  sufijo: string;
  /** siglas declaradas entre corchetes, p. ej. "Intergovernmental Panel on Climate Change [IPCC]" */
  alias?: string[];
}

const ANIO = String.raw`((?:19|20)\d\d)([a-z])?|s\.\s?f\.|n\.\s?d\.|en prensa`;
const RE_PARTE = new RegExp(String.raw`^((?:(?:de|del|van|von|da|di|du|le|la)\s+)?[A-ZÁÉÍÓÚÑ].*?),?\s*(?:${ANIO})(?![\p{L}\d])`, 'u');
const RE_NARRATIVA = new RegExp(
  String.raw`((?:[A-ZÁÉÍÓÚÑ][\p{L}'’\-]*)(?:\s+[A-ZÁÉÍÓÚÑ][\p{L}'’\-]*)?(?:\s+(?:(?:y|e|&|de|del|la|las|los|van|von|der)\s+)+[A-ZÁÉÍÓÚÑ][\p{L}'’\-]*|\s+et al\.?|(?:,\s+[A-ZÁÉÍÓÚÑ][\p{L}'’\-]*)+(?=\s+(?:y|e|&)\s+[A-ZÁÉÍÓÚÑ]))*)\s*\((?:(?:19|20)\d\d[a-z]?|s\.\s?f\.|en prensa)(?:[,;][^)]*)?\)`,
  'gu',
);
const RE_ANIO_SUELTO = new RegExp(String.raw`(?:(?:19|20)\d\d[a-z]?|s\.\s?f\.|n\.\s?d\.|en prensa)`);
const PREFIJOS = /^(?:ver|v[eé]ase|cf\.|p\.\s?ej\.,?|por ejemplo,?|e\.g\.,?|v\.\s?gr\.,?|tambi[eé]n|seg[uú]n)\s+/i;

/** Primer autor de un bloque "Pérez y López", "Pérez et al.", "Pérez, López y Díaz", "Organización X [OMS]" */
export function primerAutor(bloque: string): string {
  let b = bloque.replace(/\[[^\]]*\]/g, '').trim();
  b = b.split(/\s+(?:y|e|&|and)\s+|,|\s+et al\.?/i)[0];
  return normalizar(b.replace(/[.\s]+$/, ''));
}

/** Sigla declarada entre corchetes o, si el autor empieza por una palabra en mayúsculas, esa palabra. */
function siglaDe(bloque: string): string | undefined {
  const c = /\[([^\]]+)\]/.exec(bloque);
  if (c) return normalizar(c[1]).trim();
  const w = /^([A-ZÁÉÍÓÚÑ]{2,10})(?![\p{L}])/u.exec(bloque.trim());
  return w ? normalizar(w[1]) : undefined;
}

/** Iniciales de las palabras con mayúscula de un autor corporativo: «Food and Agriculture Organization…» → «faoun». */
function iniciales(autores: string): string {
  return [...autores.matchAll(/(?:^|\s)([A-ZÁÉÍÓÚÑ])[\p{L}]+/gu)].map((x) => x[1]).join('').toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function partirAnio(a: string): { anio: string; sufijo: string } {
  const m = /^((?:19|20)\d\d)([a-z])?$/.exec(a);
  if (m) return { anio: m[1], sufijo: m[2] ?? '' };
  const v = a.toLowerCase().replace(/\s+/g, ' ').replace(/^(s|n)\.\s?(f|d)\.$/, 's.f.');
  return { anio: v, sufijo: '' };
}

export function extraerCitas(texto: string): Cita[] {
  const citas: Cita[] = [];
  // Citas entre paréntesis
  const reGrupo = /\(([^()]*)\)/g;
  let g: RegExpExecArray | null;
  while ((g = reGrupo.exec(texto))) {
    const contenido = g[1];
    if (!RE_ANIO_SUELTO.test(contenido)) continue;
    for (let parte of contenido.split(';')) {
      parte = parte.trim().replace(PREFIJOS, '');
      const m = RE_PARTE.exec(parte);
      if (!m) continue;
      const anioTxt = m[2] ? m[2] + (m[3] ?? '') : /s\.\s?f\.|n\.\s?d\./i.test(parte) ? 's.f.' : 'en prensa';
      const { anio, sufijo } = partirAnio(anioTxt);
      const clave = primerAutor(m[1]);
      if (clave.length < 2) continue;
      citas.push({ clave, anio, sufijo, original: parte, sigla: siglaDe(m[1]) });
    }
  }
  // Citas narrativas: Autor (2020)
  RE_NARRATIVA.lastIndex = 0;
  let n: RegExpExecArray | null;
  while ((n = RE_NARRATIVA.exec(texto))) {
    const resto = n[0].slice(n[1].length);
    const am = new RegExp(ANIO, 'i').exec(resto);
    if (!am) continue;
    const anioTxt = am[1] ? am[1] + (am[2] ?? '') : /s\.\s?f\./i.test(am[0]) ? 's.f.' : 'en prensa';
    const { anio, sufijo } = partirAnio(anioTxt);
    // Palabras capitalizadas al inicio de oración que no son apellidos ("Según Pérez (2020)")
    const bloque = n[1].replace(/^(?:Seg[uú]n|En|Como|Para|Por|Con|Los|Las|El|La|Así|Además|Asimismo|Luego|Finalmente|Tambi[eé]n)\s+(?=[A-ZÁÉÍÓÚÑ])/u, '');
    const lista = bloque.includes(',') ? bloque.split(/,\s*|\s+(?:y|e|&)\s+/).slice(1).map((x) => normalizar(x.trim())).filter((x) => x.length >= 2) : [];
    citas.push({ clave: primerAutor(bloque), anio, sufijo, original: n[0], sigla: siglaDe(bloque), ...(lista.length ? { otros: lista } : {}) });
  }
  return citas;
}

export function analizarEntrada(texto: string): EntradaRef {
  const t = texto.replace(/\s+/g, ' ').trim();
  const reParen = new RegExp(String.raw`\((?:${ANIO})\)`, 'i');
  const m = reParen.exec(t);
  let anio: string | null = null; let sufijo = ''; let antes = t;
  if (m) {
    const { anio: a, sufijo: s } = partirAnio((m[1] ? m[1] + (m[2] ?? '') : m[0].replace(/[()]/g, '')).toLowerCase());
    anio = a; sufijo = s; antes = t.slice(0, m.index);
  } else {
    const m2 = /\b((?:19|20)\d\d)([a-z])?\b/.exec(t);
    if (m2) { anio = m2[1]; sufijo = m2[2] ?? ''; antes = t.slice(0, m2.index); }
  }
  const alias = [...antes.matchAll(/\[([^\]]+)\]/g)].map((x) => normalizar(x[1]).trim()).filter(Boolean);
  // Autor corporativo (sin iniciales de nombre de pila tras la coma): sus iniciales sirven de sigla
  const autorTxt = antes.replace(/\[[^\]]*\]/g, '').trim();
  if (!/,\s*[A-ZÁÉÍÓÚÑ]\./.test(autorTxt)) {
    const ini = iniciales(autorTxt.split(/[.(]/)[0]);
    if (ini.length >= 3) alias.push(`ini:${ini}`);
  }
  return { texto: t, autoresNorm: normalizar(autorTxt).replace(/[\s.,(]+$/, ''), anio, sufijo, alias };
}

/** ¿La cita corresponde a la entrada? (primer autor como prefijo de los autores + mismo año) */
export function citaCoincide(c: Cita, e: EntradaRef): boolean {
  if (c.otros?.length && citaCoincideClave(c, e)) return true;
  if (c.otros?.length) return c.otros.some((o) => citaCoincideClave({ ...c, clave: o, otros: undefined, sigla: undefined }, e));
  return citaCoincideClave(c, e);
}

function citaCoincideClave(c: Cita, e: EntradaRef): boolean {
  if (!e.anio || c.anio !== e.anio) return false;
  if (c.sufijo && e.sufijo && c.sufijo !== e.sufijo) return false;
  // Guiones y espacios equivalen: "García Soria" ≈ "García-Soria"
  const unir = (x: string) => x.replace(/[-‐‑]/g, ' ').replace(/\s+/g, ' ').trim();
  const a = unir(e.autoresNorm);
  const clave = unir(c.clave);
  const alias = e.alias ?? [];
  if (alias.some((al) => unir(al) === clave)) return true;
  if (c.sigla) {
    const sg = unir(c.sigla);
    if (alias.some((al) => unir(al) === sg)) return true;
    // Sigla de la cita = comienzo de las iniciales del autor corporativo: FAO ↔ Food and Agriculture Organization…
    if (sg.length >= 2 && alias.some((al) => al.startsWith('ini:') && al.slice(4).startsWith(sg.replace(/\s/g, '')))) return true;
  }
  // Candidatos: la clave completa y, si tiene varias palabras, la primera y la última
  // (cubre "Merino Gálvez" y capturas narrativas con una palabra de más, como "Ecuador Merino").
  const palabras = clave.split(' ');
  const candidatos = new Set([clave, palabras[0], palabras[palabras.length - 1]]);
  for (const k of candidatos) {
    if (k.length < 2) continue;
    if (a === k) return true;
    if (a.startsWith(k)) {
      const sig = a[k.length];
      if (sig === undefined || !/[a-z0-9]/.test(sig)) return true;
    }
  }
  return false;
}
