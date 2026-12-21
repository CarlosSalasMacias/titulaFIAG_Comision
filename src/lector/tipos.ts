/** Modelo intermedio del documento .docx (solo lo necesario para las reglas). */

export interface RunInfo {
  texto: string;
  fuente: string | null;
  tamanoPt: number | null;
  negrita: boolean;
  cursiva: boolean;
  mayusculas: boolean;
}

export type Alineacion = 'left' | 'center' | 'right' | 'both' | 'otra';

export interface FooterInfo {
  tieneCampoPagina: boolean;
  alineacion: Alineacion | null;
  texto: string;
  /** número de tabulaciones (o ptab) del párrafo que contiene el número de página */
  tabulaciones: number;
}

export interface SectPr {
  anchoCm: number | null;
  altoCm: number | null;
  margenes: { sup: number | null; inf: number | null; izq: number | null; der: number | null };
  titlePg: boolean;
  /** formato de numeración (decimal, lowerRoman, upperRoman...). null = no declarado (decimal) */
  numFmt: string | null;
  numInicio: number | null;
  /** tipo de salto de sección (nextPage por defecto) */
  tipo: string;
  footers: { default: FooterInfo | null; first: FooterInfo | null; even: FooterInfo | null };
  /** índice (en Documento.parrafos) del último párrafo de la sección */
  ultimoParrafo: number;
}

export interface Parrafo {
  /** posición en Documento.parrafos */
  idx: number;
  /** posición entre todos los elementos del cuerpo (párrafos y tablas) */
  posElemento: number;
  texto: string;
  runs: RunInfo[];
  estiloId: string | null;
  estiloNombre: string | null;
  alineacion: Alineacion;
  /** interlineado como múltiplo (regla auto); null si es exacto/mínimo o no definido */
  interlineado: number | null;
  interlineadoPt: number | null;
  interlineadoRegla: string | null;
  antesPt: number;
  despuesPt: number;
  sangriaPrimeraLineaCm: number;
  sangriaIzquierdaCm: number;
  sangriaFrancesaCm: number;
  nivelEsquema: number | null;
  numerado: { numId: number; nivel: number; formato: string | null; texto: string | null } | null;
  saltoPaginaAntes: boolean;
  contieneSaltoPagina: boolean;
  /** Word, al guardar, dejó registrado que el párrafo empieza en una página nueva (w:lastRenderedPageBreak antes del texto) */
  paginaRenderizadaAlInicio?: boolean;
  tieneImagen: boolean;
  campos: string[];
  enTabla: boolean;
}

export interface Tabla {
  posElemento: number;
  filas: number;
  texto: string;
}

export type Elemento = { tipo: 'p'; p: Parrafo } | { tipo: 'tbl'; t: Tabla };

export interface Documento {
  nombreArchivo: string;
  parrafos: Parrafo[]; // solo párrafos del cuerpo (incluye los que están en tablas, marcados enTabla)
  elementos: Elemento[];
  secciones: SectPr[];
  /** <Pages> de docProps/app.xml, si existe */
  paginasApp: number | null;
  tieneTOC: boolean;
  advertencias: string[];
}
