import { describe, expect, it } from 'vitest';
import { segmentar } from '../src/lector/segmentar';
import { todosLosSinonimos } from '../src/perfiles';
import { abrir } from './ayudas';

describe('lector de .docx', () => {
  it('resuelve la herencia de estilos y docDefaults', async () => {
    const doc = await abrir('anteproyecto_proyecto_ok.docx');
    const cuerpo = doc.parrafos.find((p) => p.texto.length > 300)!;
    expect(cuerpo.runs[0].fuente).toBe('Times New Roman');
    expect(cuerpo.runs[0].tamanoPt).toBe(12);
    expect(cuerpo.interlineado).toBeCloseTo(1.5);
    expect(cuerpo.alineacion).toBe('both');
    expect(cuerpo.despuesPt).toBe(6);
  });

  it('lee página A4, márgenes y secciones', async () => {
    const doc = await abrir('informe_final_ok.docx');
    expect(doc.secciones).toHaveLength(3); // preliminares, cuerpo y anexos (sin número de página)
    const s = doc.secciones[1];
    expect(s.anchoCm).toBeCloseTo(21.0, 1);
    expect(s.altoCm).toBeCloseTo(29.7, 1);
    expect(s.margenes.izq).toBeCloseTo(3.5, 1);
    expect(s.margenes.sup).toBeCloseTo(2.5, 1);
  });

  it('lee numeración de páginas: romanos en la primera sección, titlePg y campo PAGE a la derecha', async () => {
    const doc = await abrir('informe_final_ok.docx');
    const [s1, s2] = doc.secciones;
    expect(s1.numFmt).toBe('lowerRoman');
    expect(s1.titlePg).toBe(true);
    expect(s1.footers.first?.tieneCampoPagina).toBe(false);
    expect(s1.footers.default?.tieneCampoPagina).toBe(true);
    expect(s2.numFmt).toBe('decimal');
    expect(s2.footers.default?.alineacion).toBe('right');
  });

  it('segmenta títulos y delimita la portada', async () => {
    const doc = await abrir('anteproyecto_proyecto_ok.docx');
    const est = segmentar(doc, todosLosSinonimos());
    expect(est.portadaTexto).toContain('Anteproyecto de Trabajo de titulación');
    expect(est.portadaTexto).not.toContain('Formulación');
    const nombres = est.titulos.map((t) => t.limpio);
    expect(nombres).toContain('Marco teórico');
    expect(nombres).toContain('Referencias bibliográficas');
  });

  it('rechaza archivos que no son .docx', async () => {
    const { leerDocx } = await import('../src/lector/docx');
    await expect(leerDocx(new Uint8Array([1, 2, 3]))).rejects.toThrow();
  });
});

describe('título de índice con estilo «TOC Heading»', () => {
  it('reconoce «Índice de figuras» como título de sección', async () => {
    const { Document, Packer, Paragraph, TextRun } = await import('docx');
    const { leerDocx } = await import('../src/lector/docx');
    const d = new Document({
      styles: { paragraphStyles: [
        { id: 'TOCHeading', name: 'TOC Heading', run: { color: '2F5496', size: 22 } },
        { id: 'Title', name: 'Title', run: { size: 28 } },
      ] },
      sections: [{ children: [
        new Paragraph({ children: [new TextRun('Portada')] }),
        new Paragraph({ style: 'TOCHeading', children: [new TextRun('Índice de figuras')] }),
        new Paragraph({ children: [new TextRun('Figura 1. pH del suelo\t34')] }),
        new Paragraph({ style: 'Title', children: [new TextRun('Índice de tablas')] }),
        new Paragraph({ style: 'Title', children: [new TextRun('Un título de portada cualquiera')] }),
      ] }],
    });
    const doc = await leerDocx(await Packer.toBuffer(d), 't.docx');
    const est = segmentar(doc, todosLosSinonimos());
    const titulos = est.titulos.map((t) => t.limpio);
    expect(titulos).toContain('Índice de figuras');
    expect(titulos).toContain('Índice de tablas');
    expect(titulos).not.toContain('Un título de portada cualquiera');
    expect(titulos).not.toContain('Figura 1. pH del suelo 34');
  });
});
