import { construirContexto, type OpcionesRevision } from './contexto';
import { reglasContenido } from './contenido';
import { reglasEstructura, reglasExtension, reglasPortada } from './estructura';
import { reglasFormato } from './formato';
import { reglasReferencias } from './referencias';
import type { Hallazgo, Severidad, Verificacion } from './tipos';
import type { Documento } from '../lector/tipos';
import type { Perfil } from '../perfiles';

export interface ResultadoRevision {
  perfil: Perfil;
  tituloDetectado: string | null;
  verificaciones: Verificacion[];
  hallazgos: Hallazgo[];
  conteo: Record<Severidad, number>;
  semaforo: 'rojo' | 'amarillo' | 'verde';
  paginasApp: number | null;
  advertencias: string[];
  anioActual: number;
}

const ORDEN: Record<Severidad, number> = { critico: 0, importante: 1, sugerencia: 2 };

export function revisar(doc: Documento, perfil: Perfil, opciones: OpcionesRevision = {}): ResultadoRevision {
  const ctx = construirContexto(doc, perfil, opciones);
  const verificaciones: Verificacion[] = [
    ...reglasPortada(ctx),
    ...reglasFormato(ctx),
    ...reglasEstructura(ctx),
    ...reglasExtension(ctx),
    ...reglasReferencias(ctx),
    ...reglasContenido(ctx),
  ];
  const hallazgos = verificaciones.flatMap((v) => v.hallazgos).sort((a, b) => ORDEN[a.severidad] - ORDEN[b.severidad]);
  const conteo: Record<Severidad, number> = { critico: 0, importante: 0, sugerencia: 0 };
  for (const h of hallazgos) conteo[h.severidad]++;
  const semaforo = conteo.critico > 0 ? 'rojo' : conteo.importante > 0 ? 'amarillo' : 'verde';
  return {
    perfil, tituloDetectado: ctx.tituloPortada, verificaciones, hallazgos, conteo, semaforo,
    paginasApp: doc.paginasApp, advertencias: doc.advertencias, anioActual: ctx.anioActual,
  };
}

export type { Hallazgo, Severidad, Verificacion } from './tipos';
