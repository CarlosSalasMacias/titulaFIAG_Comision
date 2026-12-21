import { normalizarTexto, ubicacionMencionada } from './texto';
import type { Fuente, Observacion } from './tipos';

export interface AutorInfo {
  nombre: string;
  comentarios: number;
  respuestas: number;
  cambios: number;
  /** propuesta inicial: ¿es revisor? */
  esRevisor: boolean;
}

/**
 * Autores encontrados en los .docx y su rol propuesto:
 * - quien escribe comentarios iniciales o firma cambios en la versión del revisor → revisor;
 * - quien solo responde comentarios o solo tiene cambios en el documento corregido → estudiante.
 */
export function autoresDe(fuentes: Fuente[]): AutorInfo[] {
  const mapa = new Map<string, AutorInfo & { enVersionRevisor: boolean }>();
  const de = (n: string): AutorInfo & { enVersionRevisor: boolean } => {
    let a = mapa.get(n);
    if (!a) { a = { nombre: n, comentarios: 0, respuestas: 0, cambios: 0, esRevisor: false, enVersionRevisor: false }; mapa.set(n, a); }
    return a;
  };
  for (const f of fuentes) {
    if (!f.anotaciones) continue;
    for (const c of f.anotaciones.comentarios) {
      const a = de(c.autor);
      if (c.padre) a.respuestas++; else a.comentarios++;
      if (f.rol === 'revisor') a.enVersionRevisor = true;
    }
    for (const c of f.anotaciones.cambios) {
      const a = de(c.autor);
      a.cambios++;
      if (f.rol === 'revisor') a.enVersionRevisor = true;
    }
  }
  return [...mapa.values()].map(({ enVersionRevisor, ...a }) => ({ ...a, esRevisor: enVersionRevisor || a.comentarios > 0 }))
    .sort((x, y) => Number(y.esRevisor) - Number(x.esRevisor) || x.nombre.localeCompare(y.nombre));
}

/** Construye la lista de observaciones de todas las fuentes. `divisor` separa el texto de un informe en observaciones. */
export function construirObservaciones(
  fuentes: Fuente[], revisores: Set<string>, divisor: (texto: string, fuente: Fuente) => string[],
): Observacion[] {
  const obs: Observacion[] = [];
  const vistos = new Set<string>();
  let n = 0;
  const nuevoId = (): string => `O${++n}`;
  for (const f of fuentes) {
    if (f.anotaciones) {
      const { comentarios, cambios } = f.anotaciones;
      for (const c of comentarios) {
        if (c.padre || !revisores.has(c.autor)) continue;
        const clave = `c|${c.autor}|${normalizarTexto(c.texto)}|${normalizarTexto(c.textoAnclado).slice(0, 80)}`;
        if (vistos.has(clave) || !c.texto.trim()) continue;
        vistos.add(clave);
        const respuestas = comentarios.filter((r) => r.padre === c.id).map((r) => ({ autor: r.autor, texto: r.texto }));
        obs.push({
          id: nuevoId(), origen: 'comentario', fuente: f.nombre, autor: c.autor, texto: c.texto,
          contexto: c.textoAnclado || c.parrafo, respuestas: respuestas.length ? respuestas : undefined, incluir: true,
        });
      }
      for (const c of cambios) {
        if (!revisores.has(c.autor)) continue;
        const clave = `m|${c.autor}|${normalizarTexto(c.antes)}|${normalizarTexto(c.despues)}`;
        if (vistos.has(clave)) continue;
        vistos.add(clave);
        const partes: string[] = [];
        if (c.eliminado.length) partes.push(`eliminar ${c.eliminado.map((x) => `«${x}»`).join(', ')}`);
        if (c.insertado.length) partes.push(`insertar ${c.insertado.map((x) => `«${x}»`).join(', ')}`);
        obs.push({
          id: nuevoId(), origen: 'cambio', fuente: f.nombre, autor: c.autor,
          texto: `Cambio sugerido con control de cambios: ${partes.join('; ')}.`,
          contexto: c.antes, cambio: c, pendienteEnCorregido: f.rol === 'corregido', incluir: true,
        });
      }
    }
    if (f.textoInforme) {
      for (const t of divisor(f.textoInforme, f)) {
        const clave = `i|${normalizarTexto(t)}`;
        if (vistos.has(clave)) continue;
        vistos.add(clave);
        obs.push({ id: nuevoId(), origen: 'informe', fuente: f.nombre, autor: f.revisor ?? null, texto: t, ubicacionReferida: ubicacionMencionada(t), incluir: true });
      }
    }
  }
  return obs;
}

/** Cambios registrados en el documento corregido por autores que no son revisores (lo que hizo el estudiante). */
export function cambiosDelEstudiante(fuentes: Fuente[], revisores: Set<string>): string[] {
  const res: string[] = [];
  for (const f of fuentes) {
    if (f.rol !== 'corregido' || !f.anotaciones) continue;
    for (const c of f.anotaciones.cambios) {
      if (revisores.has(c.autor)) continue;
      const partes: string[] = [];
      if (c.eliminado.length) partes.push(`eliminó ${c.eliminado.map((x) => `«${x}»`).join(', ')}`);
      if (c.insertado.length) partes.push(`insertó ${c.insertado.map((x) => `«${x}»`).join(', ')}`);
      res.push(`${c.autor} ${partes.join(' y ')} (párrafo resultante: «${c.despues.slice(0, 300)}»)`);
    }
  }
  return res;
}
