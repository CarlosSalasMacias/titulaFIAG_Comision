import sinonimosJson from '../perfiles/_sinonimos.json';
import { normalizar } from './lector/texto';
import type { Severidad } from './reglas/tipos';

export interface SeccionPerfil {
  id: string;
  nombre: string;
  obligatoria: boolean;
  condicion?: 'hayTablas' | 'hayFiguras';
  severidadFalta?: Severidad;
  paginas?: { min?: number; max?: number; aprox?: number };
  norma?: string;
}

export interface FormatoPerfil {
  hoja: 'A4';
  margenesCm: { sup: number; inf: number; izq: number; der: number };
  fuente: string;
  tamanoPt: number;
  interlineado: number;
  justificado: boolean;
  espaciadoPt: number;
  sangriaPrimeraLineaCm: number | null;
  titulosPrincipales: { alineacion: 'left' | 'center'; negrita: boolean; tamanoPt: number; oracion: boolean };
  subtitulos: { alineacion: 'left' | 'center'; negrita: boolean; tamanoPt: number; maxNiveles: number } | null;
  referencias: { interlineado: number; sangriaFrancesa: boolean };
  paginacion: boolean;
  seccionesEnPaginaNueva: boolean;
  tablasFiguras: boolean;
  umbralCumplimiento: number;
  toleranciaCm: number;
}

export interface Perfil {
  id: string;
  nombre: string;
  tipo: 'anteproyecto' | 'informe_final';
  modalidad: 'proyecto' | 'articulo';
  alcance: 'completo' | 'preliminares';
  nota?: string;
  normas: { formato: string; estructura: string; portada: string; referencias?: string; contenido?: string; extension?: string };
  portada: { leyenda: string[]; leyendaTexto: string; tituloMaxPalabras: number };
  formato?: FormatoPerfil;
  extension?: { totalPaginas: { min: number; max: number } | null; sinPortada: boolean; caracteresPorPagina?: number };
  secciones: SeccionPerfil[];
  referencias?: { minTotal: number; pctUltimos10: number; minUltimos5: number | null };
  citas?: { seccion: string; minDistintas: number; minUltimos5?: number }[];
  contenido: {
    objetivos?: boolean;
    resumen?: { maxPalabras: number; palabrasClave: number };
    abstract?: boolean;
    revistas?: { min: number; seccion: string } | null;
  };
}

// Se cargan todos los archivos de perfiles/ (excepto los que empiezan con "_").
const modulos = import.meta.glob('../perfiles/[!_]*.json', { eager: true, import: 'default' }) as Record<string, Perfil>;
export const PERFILES: Perfil[] = Object.values(modulos).sort((a, b) => a.id.localeCompare(b.id));

export function obtenerPerfil(tipo: Perfil['tipo'], modalidad: Perfil['modalidad']): Perfil {
  const p = PERFILES.find((x) => x.tipo === tipo && x.modalidad === modalidad);
  if (!p) throw new Error(`No hay perfil para ${tipo}/${modalidad}`);
  return p;
}

export const SINONIMOS: Record<string, string[]> = Object.fromEntries(
  Object.entries(sinonimosJson as Record<string, unknown>).filter(([k]) => !k.startsWith('_')) as [string, string[]][],
);

/** Sinónimos normalizados de una sección. */
export function sinonimosNorm(id: string): string[] {
  return (SINONIMOS[id] ?? []).map(normalizar);
}

/** Todos los sinónimos conocidos (para delimitar la portada). */
export function todosLosSinonimos(): string[] {
  return Object.values(SINONIMOS).flat().map(normalizar);
}
