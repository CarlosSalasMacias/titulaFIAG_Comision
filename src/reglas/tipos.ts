export type Severidad = 'critico' | 'importante' | 'sugerencia';

export type Categoria = 'Portada' | 'Formato' | 'Estructura' | 'Extensión' | 'Referencias' | 'Contenido';

export interface Hallazgo {
  id: string;
  severidad: Severidad;
  mensaje: string;
  /** Sección + primeras palabras del párrafo */
  ubicacion?: string;
  /** Ejemplos adicionales de la misma regla (ubicaciones) */
  ejemplos?: string[];
  norma: string;
  comoCorregir: string;
  /** true si el valor proviene de una estimación */
  estimado?: boolean;
}

/** Resultado de una verificación (puede cumplirse o producir hallazgos). */
export interface Verificacion {
  id: string;
  categoria: Categoria;
  titulo: string;
  norma: string;
  ok: boolean;
  /** true si no se pudo evaluar (p. ej. falta información) */
  noEvaluable?: boolean;
  detalle?: string;
  hallazgos: Hallazgo[];
}
