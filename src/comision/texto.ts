/** Utilidades de texto: normalización, similitud y división de un informe en observaciones. */

export function normalizarTexto(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[«»“”"'‘’`´]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

const VACIAS = new Set('de la el en y a los las del que se por con para un una su al es lo como mas o sus este esta estos estas ser son'.split(' '));

export function palabras(s: string): string[] {
  return normalizarTexto(s).split(' ').filter((w) => w.length > 2 && !VACIAS.has(w));
}

/** Coeficiente de Dice sobre conjuntos de palabras (0-1). */
export function similitud(a: string, b: string): number {
  const A = new Set(palabras(a));
  const B = new Set(palabras(b));
  if (!A.size || !B.size) return normalizarTexto(a) === normalizarTexto(b) && normalizarTexto(a) !== '' ? 1 : 0;
  let comun = 0;
  for (const w of A) if (B.has(w)) comun++;
  return (2 * comun) / (A.size + B.size);
}

/** Proporción de las palabras de `a` que aparecen en `b` (0-1). */
export function cobertura(a: string, b: string): number {
  const A = new Set(palabras(a));
  if (!A.size) return 0;
  const B = new Set(palabras(b));
  let comun = 0;
  for (const w of A) if (B.has(w)) comun++;
  return comun / A.size;
}

export interface Coincidencia { indice: number; texto: string; puntaje: number }

/** Párrafo más parecido a `consulta` (similitud de Dice). */
export function mejorParrafo(consulta: string, parrafos: string[], medida: (a: string, b: string) => number = similitud): Coincidencia | null {
  let mejor: Coincidencia | null = null;
  parrafos.forEach((p, i) => {
    if (!p.trim()) return;
    const s = medida(consulta, p);
    if (!mejor || s > mejor.puntaje) mejor = { indice: i, texto: p, puntaje: s };
  });
  return mejor;
}

/** ¿La cita aparece (normalizada) en el documento? Acepta elipsis «...» entre fragmentos. */
export function citaEnDocumento(cita: string, textoDocNormalizado: string): boolean {
  const partes = cita.split(/\.\.\.|…|\[\.\.\.\]/).map(normalizarTexto).filter((p) => p.length >= 8);
  if (!partes.length) return normalizarTexto(cita).length > 0 && textoDocNormalizado.includes(normalizarTexto(cita));
  return partes.every((p) => textoDocNormalizado.includes(p));
}

const INICIO_ITEM = /^\s*(?:\d{1,3}\s*[.)\-–:]|\d{1,3}\.\d{1,3}\.?\s|[a-zA-Z][.)]\s|[-•*▪●◦■►–]\s*|observaci[oó]n\s*\d*\s*[:.\-–])/i;
const RUIDO = /^(estimad[oa]s?|saludos|atentamente|cordialmente|de mi consideraci[oó]n|un saludo|gracias|quedo atent|firma|ing\.|dr\.|dra\.|msc\.|ph\.?d|enviado desde|de:|para:|asunto:|fecha:|cc:)/i;

/**
 * Divide un informe de revisor (texto libre o lista) en observaciones.
 * Si hay elementos numerados o con viñetas, cada uno es una observación (con sus líneas de continuación);
 * si no, cada párrafo (separado por línea en blanco) o cada línea larga.
 */
export function dividirEnObservaciones(texto: string): string[] {
  const lineas = texto.replace(/\r/g, '').split('\n');
  const items: string[] = [];
  const conItem = lineas.filter((l) => INICIO_ITEM.test(l)).length;
  const limpiar = (s: string): string => s.replace(/\s+/g, ' ').trim();
  if (conItem >= 2) {
    let actual = '';
    for (const l of lineas) {
      if (INICIO_ITEM.test(l)) { if (actual) items.push(actual); actual = l; }
      else if (actual && l.trim()) actual += ' ' + l;
      else if (actual && !l.trim()) { items.push(actual); actual = ''; }
    }
    if (actual) items.push(actual);
  } else {
    const bloques = texto.replace(/\r/g, '').split(/\n\s*\n/);
    if (bloques.length >= 2) items.push(...bloques);
    else items.push(...lineas);
  }
  return items.map(limpiar)
    .filter((s) => s.split(' ').length >= 4 && !RUIDO.test(s))
    .map((s) => s.replace(INICIO_ITEM, '').trim() || s);
}

/** Referencia a una página, sección o capítulo dentro de una observación. */
export function ubicacionMencionada(s: string): string | undefined {
  const m = /\b(p[áa]g(?:ina)?s?\.?\s*\d+(?:\s*[-–y]\s*\d+)?|cap[íi]tulo\s+[\dIVX]+|secci[oó]n\s+[\d.]+|tabla\s+\d+|figura\s+\d+|p[áa]rrafo\s+\d+)/i.exec(s);
  return m ? m[1] : undefined;
}
