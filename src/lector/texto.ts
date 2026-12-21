/** Utilidades de texto en español. */

export function sinTildes(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/** minúsculas, sin tildes, espacios colapsados */
export function normalizar(s: string): string {
  return sinTildes(s).toLowerCase().replace(/\s+/g, ' ').trim();
}

export function palabras(s: string): string[] {
  return s.split(/\s+/).map((w) => w.trim()).filter((w) => /[\p{L}\p{N}]/u.test(w));
}

export function contarPalabras(s: string): number {
  return palabras(s).length;
}

export function primerasPalabras(s: string, n = 8): string {
  const p = s.replace(/\s+/g, ' ').trim().split(' ');
  return p.slice(0, n).join(' ') + (p.length > n ? '…' : '');
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

export function similitud(a: string, b: string): number {
  const mx = Math.max(a.length, b.length);
  return mx === 0 ? 1 : 1 - levenshtein(a, b) / mx;
}

const CONECTORES = new Set([
  'de', 'del', 'la', 'las', 'los', 'el', 'y', 'e', 'o', 'u', 'en', 'a', 'al', 'con', 'por', 'para', 'sin', 'sobre',
  'entre', 'un', 'una', 'su', 'sus', 'que', 'se', 'como', 'bajo', 'ante', 'desde', 'hacia', 'the', 'of', 'and', 'in', 'for',
]);

/** Nombres propios frecuentes en los títulos de la FIAG (no cuentan como «Title Case»). */
const NOMBRES_PROPIOS = new Set(['ecuador', 'manabi', 'portoviejo', 'santa', 'ana', 'chone', 'manta', 'jipijapa', 'rocafuerte', 'sucre', 'bolivar', 'calceta',
  'lodana', 'guayas', 'esmeraldas', 'galapagos', 'amazonia', 'costa', 'sierra', 'oriente', 'america', 'latina', 'latinoamerica', 'sudamerica', 'union', 'europea',
  'colombia', 'peru', 'mexico', 'brasil', 'africa', 'asia', 'europa', 'tecnica', 'universidad', 'facultad']);

/** Palabras que en un título solo van con mayúscula por error de formato «Título». */
const PALABRAS_DE_TITULO = new Set(['general', 'especifico', 'especificos', 'teorico', 'conceptual', 'referencial', 'metodologico', 'metodos', 'materiales',
  'bibliograficas', 'bibliografica', 'esperados', 'discusion', 'resultados', 'conclusiones', 'recomendaciones', 'problema', 'justificacion', 'antecedentes',
  'trabajo', 'actividades', 'experimental', 'estudio', 'investigacion', 'objetivos', 'objetivo']);

export type CasoTitulo = 'oracion' | 'mayusculas' | 'titulo';

/**
 * Clasifica un título: "oracion" (solo la primera en mayúscula; se toleran siglas y nombres propios aislados),
 * "mayusculas" (todo en mayúsculas) o "titulo" (Title Case: la mayoría de las palabras significativas capitalizadas).
 */
export function clasificarMayusculas(texto: string, forzarMayusculas = false): CasoTitulo {
  const limpio = texto.replace(/^[\d.\s]+/, '').replace(/^cap[ií]tulo\s+[ivxlc\d]+[.:\s-]*/i, '');
  const letras = limpio.replace(/[^\p{L}]/gu, '');
  if (letras.length >= 4 && (forzarMayusculas || letras === letras.toUpperCase())) return 'mayusculas';
  const pal = palabras(limpio).slice(1).filter((w) => {
    const n = sinTildes(w).toLowerCase().replace(/[^a-z]/g, '');
    return n.length > 3 && !CONECTORES.has(n);
  });
  if (!pal.length) return 'oracion';
  const sinLetra = (w: string): string => w.replace(/^[^\p{L}]+/u, '');
  const esSigla = (w: string): boolean => /^[\p{Lu}]{2,}$/u.test(w.replace(/[^\p{L}]/gu, ''));
  // En formato «Título» ninguna palabra de contenido va en minúscula: «Importancia del café en Ecuador» no lo es
  if (pal.some((w) => /^[\p{Ll}]/u.test(sinLetra(w)))) return 'oracion';
  const cap = pal.filter((w) => /^[\p{Lu}]/u.test(sinLetra(w)) && !esSigla(w) && !NOMBRES_PROPIOS.has(sinTildes(sinLetra(w)).toLowerCase().replace(/[^a-z]/g, '')));
  // Con una sola palabra en mayúscula solo se marca si es una palabra común de títulos («Objetivo General», «Marco Teórico»)
  if (cap.length >= 2) return 'titulo';
  return cap.length === 1 && PALABRAS_DE_TITULO.has(sinTildes(sinLetra(cap[0])).toLowerCase().replace(/[^a-z]/g, '')) ? 'titulo' : 'oracion';
}
