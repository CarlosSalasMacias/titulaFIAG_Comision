/** Tipos de la herramienta de la Comisión: observaciones de revisores y su verificación. */

export interface RespuestaComentario {
  autor: string;
  texto: string;
}

/** Comentario de Word (w:comment) con el texto del documento al que está anclado. */
export interface Comentario {
  id: string;
  autor: string;
  fecha: string | null;
  texto: string;
  /** texto del documento seleccionado por el comentario (o el párrafo donde está la marca) */
  textoAnclado: string;
  /** párrafo completo donde empieza el comentario */
  parrafo: string;
  /** id del comentario padre si es una respuesta */
  padre: string | null;
}

/** Cambios registrados (control de cambios) de un autor en un párrafo. */
export interface CambioRegistrado {
  autor: string;
  fecha: string | null;
  /** párrafo tal como estaba (texto normal + eliminado) */
  antes: string;
  /** párrafo si se aceptan los cambios (texto normal + insertado) */
  despues: string;
  eliminado: string[];
  insertado: string[];
}

export interface Anotaciones {
  comentarios: Comentario[];
  cambios: CambioRegistrado[];
  /** cambios de formato registrados (w:rPrChange, w:pPrChange), solo se cuentan */
  cambiosFormato: number;
  /** texto de cada párrafo del cuerpo aceptando los cambios */
  parrafosAceptados: string[];
}

export type Rol = 'corregido' | 'revisor';

/** Un archivo o texto con observaciones. */
export interface Fuente {
  id: string;
  nombre: string;
  tipo: 'docx' | 'pdf' | 'texto';
  rol: Rol;
  /** solo .docx */
  anotaciones?: Anotaciones;
  /** texto de un informe aparte (docx sin anotaciones, pdf o texto pegado) */
  textoInforme?: string;
  /** nombre del revisor indicado por el usuario (texto pegado) */
  revisor?: string;
}

export type OrigenObs = 'comentario' | 'cambio' | 'informe';

export interface Observacion {
  id: string;
  origen: OrigenObs;
  fuente: string;
  autor: string | null;
  texto: string;
  /** texto del documento al que se refiere (comentario anclado o párrafo con el cambio) */
  contexto?: string;
  /** respuestas al comentario (normalmente del estudiante) */
  respuestas?: RespuestaComentario[];
  cambio?: CambioRegistrado;
  /** el cambio sugerido sigue pendiente (sin aceptar ni rechazar) en el documento corregido */
  pendienteEnCorregido?: boolean;
  /** referencia de ubicación mencionada en el informe (p. ej. «pág. 12») */
  ubicacionReferida?: string;
  incluir: boolean;
}

export type Veredicto = 'atendida' | 'parcial' | 'no_atendida' | 'no_verificable' | 'sin_evaluar';

export interface Evaluacion {
  id: string;
  veredicto: Veredicto;
  /** cita textual del documento corregido que sirve de evidencia */
  cita: string;
  /** números de párrafo (1-based) del documento corregido */
  parrafos: number[];
  justificacion: string;
  /** la cita se encontró literalmente en el documento corregido */
  citaVerificada: boolean | null;
  /** quién produjo el veredicto */
  metodo: 'ia' | 'local';
}
