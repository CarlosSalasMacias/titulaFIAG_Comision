import {
  AlignmentType, Document, Footer, ImageRun, NumberFormat, Packer, PageNumber, Paragraph, Table, TableCell, TableRow, TextRun, WidthType, type ISectionOptions,
} from 'docx';
import { cita, palabrasLorem, parrafos, referencias, type RefSintetica } from './texto';

export type TipoDoc = 'anteproyecto' | 'informe';
export type Modalidad = 'proyecto' | 'articulo';

export interface Opciones {
  tipo: TipoDoc;
  modalidad: Modalidad;
  fuente: string;
  tamanoMediaPt: number; // half-points (24 = 12 pt)
  interlineado: number; // 240 = sencillo, 360 = 1,5
  margenIzq?: number; // twips
  margenSup?: number;
  titulo: string;
  portadaLeyenda?: string; // sustituye la leyenda de la portada
  omitir: string[]; // ids de sección a omitir
  refsViejas: boolean;
  objetivoGeneral: string;
  citaHuerfana: boolean;
  sinRevistas: boolean;
  titulosMayusculas: boolean;
  // informe
  sinPaginacion: boolean;
  conclusionesSinPaginaNueva: boolean;
  resumenPalabras: number;
  tablaSinTitulo: boolean;
  anexosNumerados: boolean;
}

export const BASE: Opciones = {
  tipo: 'anteproyecto', modalidad: 'proyecto', fuente: 'Times New Roman', tamanoMediaPt: 24, interlineado: 360,
  titulo: 'Efecto de la fertilización orgánica sobre el rendimiento del cultivo de maíz en Santa Ana',
  omitir: [], refsViejas: false,
  objetivoGeneral: 'Evaluar el efecto de la fertilización orgánica sobre el rendimiento del maíz en la zona centro de Manabí.',
  citaHuerfana: false, sinRevistas: false, titulosMayusculas: false,
  sinPaginacion: false, conclusionesSinPaginaNueva: false, resumenPalabras: 180, tablaSinTitulo: false, anexosNumerados: false,
};

const A4 = { width: 11906, height: 16838 };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

function aniosRefs(o: Opciones): number[] {
  if (o.tipo === 'informe') {
    return Array.from({ length: 32 }, (_, i) => (i < 26 ? 2026 - (i % 10) : 2005 + (i - 26) * 1));
  }
  if (o.refsViejas) return Array.from({ length: 10 }, (_, i) => 2003 + i);
  return Array.from({ length: 16 }, (_, i) => (i < 14 ? 2025 - (i % 8) : 2009 + (i - 14) * 2));
}

export async function construirDocx(parcial: Partial<Opciones> = {}): Promise<Buffer> {
  const o: Opciones = { ...BASE, ...parcial };
  const informe = o.tipo === 'informe';
  const proy = o.modalidad === 'proyecto';
  const refs = referencias(aniosRefs(o).length, aniosRefs(o));
  const R = (a: number, b: number): RefSintetica[] => refs.slice(a, b);

  const fuente = o.fuente;
  const sz = o.tamanoMediaPt;
  const sangria = informe ? { firstLine: 680 } : undefined;

  // ---- constructores de párrafos ----
  const cuerpo = (t: string): Paragraph => new Paragraph({ alignment: AlignmentType.JUSTIFIED, indent: sangria, children: [new TextRun(t)] });
  const cuerpos = (chars: number, c: RefSintetica[] = [], n = 5): Paragraph[] => parrafos(chars, c, n).map(cuerpo);
  const nombreTit = (t: string): string => (o.titulosMayusculas ? t.toUpperCase() : t);
  const h1 = (t: string, saltar = false): Paragraph => new Paragraph({ heading: 'Heading1', pageBreakBefore: saltar, children: [new TextRun(nombreTit(t))] });
  const h2 = (t: string): Paragraph => new Paragraph({ heading: 'Heading2', children: [new TextRun(t)] });
  const h3 = (t: string): Paragraph => new Paragraph({ heading: 'Heading3', children: [new TextRun(t)] });
  const centro = (t: string, bold = false, size = sz): Paragraph => new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 120, line: 276 }, children: [new TextRun({ text: t, bold, size })] });
  const leyenda = (t: string): Paragraph => new Paragraph({ spacing: { line: 240, before: 120, after: 120 }, indent: { firstLine: 0 }, children: [new TextRun({ text: t, size: 24 })] });

  // ---- portada ----
  const leyendaPortada = o.portadaLeyenda ?? (informe ? 'Trabajo de titulación' : 'Anteproyecto de Trabajo de titulación');
  const modalidadTxt = proy ? 'Proyecto de Investigación' : 'Artículo Académico-científico';
  const portada: Paragraph[] = [
    centro('UNIVERSIDAD TÉCNICA DE MANABÍ', true), centro('FACULTAD DE INGENIERÍAS AGROAMBIENTALES', true),
    centro('CARRERA DE INGENIERÍA AGRONÓMICA', true), centro('PERÍODO ACADÉMICO: OCTUBRE 2026 - MARZO 2027'),
    centro(leyendaPortada, true), centro('Modalidad'), centro(modalidadTxt, true),
    ...(informe ? [centro('Presentado como requisito para la obtención del título de'), centro('Ingeniero Agrónomo')] : []),
    centro('TEMA', true), centro(o.titulo, true, 28),
    ...(informe ? [] : [centro('Línea de investigación', true), centro('Producción agropecuaria sostenible')]),
    centro(informe ? 'Autor(es)' : 'Estudiante(s)', true), centro('Juan Carlos Pérez Loor'),
    centro('Tutor(a)', true), centro('Ing. María Fernanda Zambrano, Ph.D.'),
    centro('Santa Ana - Manabí, Ecuador'), centro('Diciembre 2026'),
  ];

  const omit = (id: string): boolean => o.omitir.includes(id);

  // ---- referencias ----
  const entradas: Paragraph[] = [...refs].sort((a, b) => a.autor1.localeCompare(b.autor1, 'es')).map((r) => new Paragraph({
    spacing: { line: 240, after: 0 }, indent: { left: 720, hanging: 720 },
    children: [new TextRun(r.texto.normal), new TextRun({ text: r.texto.revista, italics: true }), new TextRun(r.texto.resto)],
  }));

  // ---- tablas ----
  const celda = (t: string): TableCell => new TableCell({ children: [new Paragraph({ spacing: { line: 240 }, children: [new TextRun({ text: t, size: 22 })] })] });
  const tabla = (filas: string[][]): Table => new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: filas.map((f) => new TableRow({ children: f.map(celda) })) });

  let hijos: Paragraph[] | (Paragraph | Table)[] = [];
  const seccs: ISectionOptions[] = [];
  const margen = { top: o.margenSup ?? 1417, bottom: 1417, left: o.margenIzq ?? (informe ? 1984 : 1417), right: 1417, header: 709, footer: 709 };
  const pie = (): Footer => new Footer({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ children: [PageNumber.CURRENT] })] })] });
  const pieVacio = (): Footer => new Footer({ children: [new Paragraph('')] });

  if (!informe) {
    const c: (Paragraph | Table)[] = [...portada];
    if (!(omit('introduccion'))) {
      c.push(h1('Introducción/Antecedentes', true));
      if (proy) c.push(...cuerpos(3600, R(0, 6)));
      else c.push(...cuerpos(7000, R(0, 10), 5));
      if (o.citaHuerfana) c.push(cuerpo('Otros estudios recientes coinciden con estos hallazgos (Zeta, 2019).'));
    }
    if (proy) {
      if (!omit('formulacion_problema')) { c.push(h1('Formulación del problema')); c.push(...cuerpos(1300, [], 4)); }
      if (!omit('justificacion')) { c.push(h1('Justificación')); c.push(...cuerpos(1300, [], 4)); }
      if (!omit('objetivos')) {
        c.push(h1('Objetivos'));
        c.push(cuerpo('Objetivo general'), cuerpo(o.objetivoGeneral), cuerpo('Objetivos específicos'));
        for (const t of ['Determinar el contenido de nutrientes de los abonos orgánicos disponibles en la zona.', 'Comparar el rendimiento del maíz con distintas dosis de abono.', 'Analizar la rentabilidad económica de los tratamientos evaluados.']) c.push(cuerpo(t));
      }
      if (!omit('marco_teorico')) { c.push(h1('Marco teórico')); c.push(...cuerpos(9000, R(3, 16))); }
      if (!omit('metodologia')) { c.push(h1('Metodología')); c.push(...cuerpos(6000, [])); }
    } else if (!omit('metodologia')) {
      c.push(h1('Metodología'));
      c.push(...cuerpos(4300, R(10, 16), 5));
      c.push(cuerpo('Las revistas potenciales para la publicación del artículo son las siguientes:'));
      if (!o.sinRevistas) {
        ['Revista Terra Latinoamericana (Scopus)', 'Agronomía Colombiana (Scopus)', 'Scientia Agropecuaria (Latindex 2.0)', 'Ciencia y Tecnología Agropecuaria (Latindex 2.0)', 'Chilean Journal of Agricultural Research (WoS)']
          .forEach((t, i) => c.push(new Paragraph({ alignment: AlignmentType.JUSTIFIED, children: [new TextRun(`${i + 1}. Revista: ${t}.`)] })));
      }
    }
    if (!omit('resultados_esperados')) { c.push(h1('Resultados esperados')); c.push(...cuerpos(proy ? 1200 : 3000, [], 4)); }
    if (!omit('cronograma')) {
      c.push(h1('Cronograma de trabajo'));
      c.push(cuerpo('Las actividades se ejecutarán durante dos períodos académicos, según se detalla a continuación.'));
      c.push(tabla([['Actividad', 'Mes 1', 'Mes 2', 'Mes 3'], ['Revisión bibliográfica', 'X', 'X', ''], ['Establecimiento del ensayo', '', 'X', 'X'], ['Análisis de datos', '', '', 'X']]));
    }
    if (!omit('referencias')) {
      c.push(h1('Referencias bibliográficas'));
      c.push(...entradas);
    }
    hijos = c;
    seccs.push({ properties: { page: { size: A4, margin: margen } }, children: c });
  } else if (!proy) {
    // ---------------- informe final (artículo): solo preliminares ----------------
    const c: (Paragraph | Table)[] = [...portada];
    if (!omit('certificacion_tutor')) { c.push(h1('Certificación del tutor', true)); c.push(cuerpo('Certifico que el trabajo de titulación fue desarrollado bajo mi tutoría.')); }
    if (!omit('certificacion_tribunal')) { c.push(h1('Certificación del Tribunal de defensa', true)); c.push(cuerpo('El Tribunal de defensa certifica que el trabajo fue sustentado y aprobado.')); }
    if (!omit('constancia_aceptacion')) { c.push(h1('Constancia de aceptación del artículo', true)); c.push(cuerpo('El editor de la revista certifica que el artículo fue aceptado para su publicación.')); }
    seccs.push({ properties: { page: { size: A4, margin: margen } }, children: c });
  } else {
    // ---------------- informe final (proyecto) ----------------
    const sec1: (Paragraph | Table)[] = [...portada];
    const idxTutor = refs.length; void idxTutor;
    if (!omit('certificacion_tutor')) { sec1.push(h1('Certificación del tutor', true)); sec1.push(cuerpo('Certifico que el trabajo de titulación fue desarrollado por el estudiante bajo mi tutoría y cumple con los requisitos establecidos.')); }
    if (!omit('certificacion_tribunal')) { sec1.push(h1('Certificación del Tribunal de defensa', true)); sec1.push(cuerpo('Los miembros del Tribunal de defensa certifican que el trabajo de titulación fue sustentado y aprobado.')); }
    if (!omit('declaracion_autoria')) { sec1.push(h1('Declaración sobre derechos de autor', true)); sec1.push(cuerpo('El autor declara que el contenido es original y cede los derechos a la Universidad Técnica de Manabí conforme a la normativa vigente.')); }
    sec1.push(h1('Índice general', true)); sec1.push(new Paragraph({ children: [new TextRun('Contenido…')] }));
    sec1.push(h1('Índice de tablas', true)); sec1.push(new Paragraph({ children: [new TextRun('Tabla 1. Contenido de nutrientes de los abonos evaluados')] }));
    sec1.push(h1('Índice de figuras', true)); sec1.push(new Paragraph({ children: [new TextRun('Figura 1. Rendimiento por tratamiento')] }));
    sec1.push(h1('Resumen', true));
    sec1.push(cuerpo(palabrasLorem(o.resumenPalabras)));
    sec1.push(new Paragraph({ children: [new TextRun({ text: 'Palabras clave: ', bold: true }), new TextRun('abonos orgánicos, productividad agrícola, nutrición vegetal, sostenibilidad, Manabí')] }));
    sec1.push(h1('Abstract', true));
    sec1.push(cuerpo('Organic fertilization improves soil properties and crop yield in tropical agroecosystems. This study evaluated different doses of organic fertilizer and measured yield, growth and profitability under field conditions.'));
    sec1.push(new Paragraph({ children: [new TextRun({ text: 'Keywords: ', bold: true }), new TextRun('organic fertilizers, agricultural productivity, plant nutrition, sustainability, Manabí')] }));

    const sec2: (Paragraph | Table)[] = [];
    sec2.push(h1('Introducción', true)); sec2.push(...cuerpos(5000, R(0, 6)));
    sec2.push(h1('Objetivos', true));
    sec2.push(cuerpo('Objetivo general'), cuerpo(o.objetivoGeneral), cuerpo('Objetivos específicos'));
    for (const t of ['Determinar el contenido de nutrientes de los abonos orgánicos.', 'Comparar el rendimiento del maíz con distintas dosis.', 'Analizar la rentabilidad de los tratamientos.']) sec2.push(cuerpo(t));
    sec2.push(h1('Capítulo I', true)); sec2.push(h1('Marco teórico'));
    sec2.push(h2('1.1 Fertilización orgánica')); sec2.push(...cuerpos(4000, R(3, 17)));
    sec2.push(h3('1.1.1 Compostaje')); sec2.push(...cuerpos(4000, R(17, 30)));
    sec2.push(h1('Capítulo II', true)); sec2.push(h1('Metodología'));
    sec2.push(h2('2.1 Diseño experimental'));
    sec2.push(cuerpo('Los tratamientos y su contenido de nutrientes se presentan en la Tabla 1. ' + parrafos(500, [])[0]));
    if (!o.tablaSinTitulo) sec2.push(leyenda('Tabla 1. Contenido de nutrientes de los abonos evaluados'));
    sec2.push(tabla([['Abono', 'N (%)', 'P (%)'], ['Compost', '1,8', '0,6'], ['Bocashi', '2,1', '0,9']]));
    sec2.push(...cuerpos(2500, R(30, 32), 5));
    sec2.push(h1('Capítulo III', true)); sec2.push(h1('Resultados y discusión'));
    sec2.push(cuerpo('El rendimiento por tratamiento se muestra en la Figura 1. ' + parrafos(500, [])[0]));
    sec2.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { line: 240 }, children: [new ImageRun({ type: 'png', data: PNG, transformation: { width: 200, height: 100 } })] }));
    sec2.push(leyenda('Figura 1. Rendimiento por tratamiento'));
    sec2.push(...cuerpos(2500, []));
    sec2.push(h1('Conclusiones', !o.conclusionesSinPaginaNueva)); sec2.push(...cuerpos(1200, []));
    sec2.push(h1('Recomendaciones', true)); sec2.push(...cuerpos(800, []));
    sec2.push(h1('Referencias bibliográficas', true)); sec2.push(...entradas);
    // Los anexos van en su propia sección de Word, sin número de página (Anexo 5)
    const sec3 = [h1('Anexos'), cuerpo('Anexo 1. Registro fotográfico del ensayo en campo.')];

    const romano = { start: 1, formatType: NumberFormat.LOWER_ROMAN };
    seccs.push({
      properties: { page: { size: A4, margin: margen, pageNumbers: romano }, titlePage: true },
      footers: o.sinPaginacion ? undefined : { default: pie(), first: pieVacio() },
      children: sec1,
    });
    seccs.push({
      properties: { page: { size: A4, margin: margen, pageNumbers: { start: 1, formatType: NumberFormat.DECIMAL } } },
      footers: o.sinPaginacion ? undefined : { default: pie() },
      children: sec2,
    });
    seccs.push({
      properties: { page: { size: A4, margin: margen } },
      footers: o.sinPaginacion ? undefined : { default: o.anexosNumerados ? pie() : pieVacio() },
      children: sec3,
    });
    hijos = [];
  }
  void hijos; void cita;

  const doc = new Document({
    creator: 'Generador de pruebas TitulaFIAG',
    styles: {
      default: {
        document: { run: { font: fuente, size: sz }, paragraph: { alignment: AlignmentType.JUSTIFIED, spacing: { line: o.interlineado, after: 120 } } },
        heading1: { run: { font: 'Times New Roman', size: 28, bold: true, color: '000000' }, paragraph: { alignment: informe ? AlignmentType.CENTER : AlignmentType.LEFT, spacing: { before: 240, after: 120, line: 276 }, outlineLevel: 0 } },
        heading2: { run: { font: 'Times New Roman', size: 24, bold: true, color: '000000' }, paragraph: { alignment: AlignmentType.LEFT, spacing: { before: 200, after: 120, line: 276 }, outlineLevel: 1 } },
        heading3: { run: { font: 'Times New Roman', size: 24, bold: true, color: '000000' }, paragraph: { alignment: AlignmentType.LEFT, spacing: { before: 200, after: 120, line: 276 }, outlineLevel: 2 } },
      },
    },
    sections: seccs,
  });
  return Packer.toBuffer(doc);
}
