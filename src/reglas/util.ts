import { MAX_EJEMPLOS } from '../config';
import type { Parrafo } from '../lector/tipos';
import type { Categoria, Hallazgo, Severidad, Verificacion } from './tipos';
import { ubicacion, type Contexto } from './contexto';

export const fmtNum = (n: number, dec = 1): string => n.toFixed(dec).replace('.', ',');
export const fmtPct = (x: number): string => `${Math.round(x * 100)} %`;

export function verificacion(
  id: string, categoria: Categoria, titulo: string, norma: string, hallazgos: Hallazgo[], extra: Partial<Verificacion> = {},
): Verificacion {
  return { id, categoria, titulo, norma, ok: hallazgos.length === 0 && !extra.noEvaluable, hallazgos, ...extra };
}

export function hallazgo(
  id: string, severidad: Severidad, mensaje: string, norma: string, comoCorregir: string, extra: Partial<Hallazgo> = {},
): Hallazgo {
  return { id, severidad, mensaje, norma, comoCorregir, ...extra };
}

export interface ResultadoPct { total: number; malos: Parrafo[]; pct: number }

export function evaluarPct(ps: Parrafo[], cumple: (p: Parrafo) => boolean): ResultadoPct {
  const malos = ps.filter((p) => !cumple(p));
  return { total: ps.length, malos, pct: ps.length ? (ps.length - malos.length) / ps.length : 1 };
}

/** Valores observados más frecuentes en los párrafos que no cumplen. */
export function resumenObservado(malos: Parrafo[], valor: (p: Parrafo) => string, max = 3): string {
  const cuenta = new Map<string, number>();
  for (const p of malos) { const v = valor(p); cuenta.set(v, (cuenta.get(v) ?? 0) + 1); }
  return [...cuenta.entries()].sort((a, b) => b[1] - a[1]).slice(0, max).map(([v, n]) => `${v} (${n})`).join(', ');
}

/** Hallazgo por porcentaje de cumplimiento en párrafos (se emite si pct < umbral). */
export function hallazgoPct(
  ctx: Contexto, id: string, severidad: Severidad, r: ResultadoPct, umbral: number, descripcion: string,
  observado: string, norma: string, comoCorregir: string,
): Hallazgo[] {
  if (r.total === 0 || r.pct >= umbral) return [];
  const ej = r.malos.slice(0, MAX_EJEMPLOS).map((p) => ubicacion(ctx, p));
  return [hallazgo(id, severidad,
    `Solo el ${fmtPct(r.pct)} de los párrafos del cuerpo (${r.total - r.malos.length} de ${r.total}) ${descripcion}.` +
    (observado ? ` Se encontró: ${observado}.` : ''),
    norma, comoCorregir, { ubicacion: ej[0], ejemplos: ej.slice(1) })];
}

export function conMargen(valor: number, objetivo: number, tol: number): boolean {
  return Math.abs(valor - objetivo) <= tol + 0.011;
}

/** Proporción de caracteres de un párrafo cuyo run cumple el predicado. */
export function proporcionRuns(p: Parrafo, pred: (r: Parrafo['runs'][number]) => boolean): number {
  let total = 0; let ok = 0;
  for (const r of p.runs) {
    const n = r.texto.trim().length;
    if (!n) continue;
    total += n;
    if (pred(r)) ok += n;
  }
  return total ? ok / total : 1;
}
