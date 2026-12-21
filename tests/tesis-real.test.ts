import { describe, expect, it } from 'vitest';
import { leerDocx } from '../src/lector/docx';
import { segmentar } from '../src/lector/segmentar';
import { clasificarMayusculas } from '../src/lector/texto';
import { obtenerPerfil, todosLosSinonimos } from '../src/perfiles';
import { revisar } from '../src/reglas';

// Casos tomados de una tesis real (informe final) revisada con la app.

import { docxDesdeCuerpo, p } from './docx-crudo';

describe('títulos en una tesis real', () => {
  it('«Índice de figuras» con el campo TOC en el mismo párrafo del título', async () => {
    const titulo = `<w:p><w:pPr><w:pStyle w:val="Ttulo1"/></w:pPr><w:r><w:lastRenderedPageBreak/><w:t>Índice de figuras</w:t></w:r><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText> TOC \\h \\z \\c "Figura" </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r></w:p>`;
    const entrada = `<w:p><w:r><w:t>Figura 1. pH del suelo</w:t></w:r><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText> PAGEREF _Toc1 \\h </w:instrText></w:r><w:r><w:t>34</w:t></w:r></w:p>`;
    const doc = await leerDocx(await docxDesdeCuerpo(p('Portada') + titulo + entrada), 't.docx');
    const est = segmentar(doc, todosLosSinonimos());
    expect(est.titulos.map((t) => t.limpio)).toContain('Índice de figuras');
    expect(est.titulos.map((t) => t.limpio)).not.toContain('Figura 1. pH del suelo34');
    expect(doc.parrafos[1].paginaRenderizadaAlInicio).toBe(true);
  });

  it('una ecuación centrada en negrita no es un título', async () => {
    const neg = '<w:b/>';
    const doc = await leerDocx(await docxDesdeCuerpo(p('Portada') + p('Metodología', '<w:pStyle w:val="Ttulo1"/>') + p('CF = C_Cd / C_ref', '<w:jc w:val="center"/>', neg) + p('Er = Tr × CF', '<w:jc w:val="center"/>', neg)), 't.docx');
    const est = segmentar(doc, todosLosSinonimos());
    expect(est.titulos.map((t) => t.limpio)).toEqual(['Metodología']);
  });

  it('mayúsculas: una sigla sola no es un título en MAYÚSCULAS; la última palabra decide el formato «Título»', () => {
    expect(clasificarMayusculas('Regulación de la Unión Europea para cacao')).toBe('oracion');
    expect(clasificarMayusculas('Fase 2: Diseño y Desarrollo Tecnológico')).toBe('titulo');
    expect(clasificarMayusculas('Marco Teórico de la Investigación')).toBe('titulo');
  });
});

describe('reglas sobre una tesis real', () => {
  it('objetivos con subtítulos, sigla en un subtítulo y el rol «Tutor» bajo una firma', async () => {
    const h1 = '<w:pStyle w:val="Ttulo1"/><w:pageBreakBefore/>';
    const h2 = '<w:pStyle w:val="Ttulo2"/>';
    const cuerpo = p('Trabajo de titulación. Presentado como requisito para la obtención del título de Ingeniero Agrícola')
      + p('Certificación del tutor del trabajo de titulación', h1) + p('Texto de la certificación del tutor.') + p('Tutor', '<w:jc w:val="center"/>', '<w:b/>')
      + p('Objetivos', h1)
      + p('Objetivo general', h2) + p('Determinar la relación entre las propiedades del suelo y el cadmio.')
      + p('Objetivos específicos', h2) + p('Caracterizar las propiedades fisicoquímicas del suelo.') + p('Estimar el riesgo ambiental del cadmio.')
      + p('Capítulo I: Marco teórico', h1) + p('1.7.1. TULSMA', h2) + p('El TULSMA es la norma ambiental vigente.');
    const doc = await leerDocx(await docxDesdeCuerpo(cuerpo), 't.docx');
    const r = revisar(doc, obtenerPerfil('informe_final', 'proyecto'), { anioActual: 2026 });
    const ids = r.hallazgos.map((h) => h.id);
    expect(ids).not.toContain('contenido.objetivos');
    expect(ids).not.toContain('formato.titulos_mayusculas');
    expect(r.hallazgos.find((h) => h.id === 'formato.titulos')?.mensaje ?? '').not.toContain('Tutor');
    expect(r.hallazgos.find((h) => h.id === 'formato.pagina_nueva')?.mensaje ?? '').not.toContain('Tutor');
  });
});
