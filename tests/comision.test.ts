import JSZip from 'jszip';
import { describe, expect, it, vi } from 'vitest';
import { leerAnotaciones } from '../src/comision/anotaciones';
import { evaluarConIA } from '../src/comision/evaluacion-ia';
import { evaluarLocal } from '../src/comision/evaluacion-local';
import { generarJSON, listarModelos } from '../src/comision/gemini';
import { autoresDe, cambiosDelEstudiante, construirObservaciones } from '../src/comision/observaciones';
import { citaEnDocumento, dividirEnObservaciones, normalizarTexto } from '../src/comision/texto';
import type { Fuente } from '../src/comision/tipos';

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const W14 = 'http://schemas.microsoft.com/office/word/2010/wordml';
const W15 = 'http://schemas.microsoft.com/office/word/2012/wordml';
const r = (t: string): string => `<w:r><w:t xml:space="preserve">${t}</w:t></w:r>`;
const ins = (a: string, t: string): string => `<w:ins w:id="9" w:author="${a}" w:date="2026-11-01T10:00:00Z">${r(t)}</w:ins>`;
const del = (a: string, t: string): string => `<w:del w:id="8" w:author="${a}" w:date="2026-11-01T10:00:00Z"><w:r><w:delText xml:space="preserve">${t}</w:delText></w:r></w:del>`;

async function docx(cuerpo: string, comentarios?: string, extendidos?: string): Promise<ArrayBuffer> {
  const z = new JSZip();
  z.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>');
  z.file('word/document.xml', `<?xml version="1.0"?><w:document xmlns:w="${W}"><w:body>${cuerpo}</w:body></w:document>`);
  if (comentarios) z.file('word/comments.xml', `<?xml version="1.0"?><w:comments xmlns:w="${W}" xmlns:w14="${W14}">${comentarios}</w:comments>`);
  if (extendidos) z.file('word/commentsExtended.xml', `<?xml version="1.0"?><w15:commentsEx xmlns:w15="${W15}">${extendidos}</w15:commentsEx>`);
  return z.generateAsync({ type: 'arraybuffer' });
}

const comentario = (id: string, autor: string, texto: string, paraId: string): string =>
  `<w:comment w:id="${id}" w:author="${autor}" w:date="2026-11-01T10:00:00Z"><w:p w14:paraId="${paraId}">${r(texto)}</w:p></w:comment>`;

describe('lectura de comentarios y control de cambios', () => {
  it('lee comentarios anclados, respuestas y cambios por autor', async () => {
    const cuerpo = [
      `<w:p>${r('La investigación se realizó en ')}<w:commentRangeStart w:id="0"/>${r('la provincia de Manabí')}<w:commentRangeEnd w:id="0"/><w:r><w:commentReference w:id="0"/></w:r>${r(' durante 2025.')}</w:p>`,
      `<w:p>${r('El rendimiento ')}${del('Revisor Uno', 'fue muy bueno')}${ins('Revisor Uno', 'aumentó 12 %')}${r(' con riego.')}</w:p>`,
      `<w:p>${r('Texto del estudiante ')}${ins('Estudiante', 'agregado nuevo')}</w:p>`,
    ].join('');
    const a = await leerAnotaciones(await docx(cuerpo,
      comentario('0', 'Revisor Uno', 'Indique el cantón y las coordenadas.', '1A') + comentario('1', 'Estudiante', 'Se agregó el cantón Portoviejo.', '1B'),
      '<w15:commentEx w15:paraId="1A" w15:done="0"/><w15:commentEx w15:paraId="1B" w15:paraIdParent="1A" w15:done="0"/>'));
    expect(a.comentarios).toHaveLength(2);
    const c0 = a.comentarios.find((c) => c.id === '0')!;
    expect(c0.textoAnclado).toBe('la provincia de Manabí');
    expect(c0.parrafo).toContain('La investigación se realizó');
    expect(a.comentarios.find((c) => c.id === '1')!.padre).toBe('0');
    expect(a.cambios).toHaveLength(2);
    const cr = a.cambios.find((c) => c.autor === 'Revisor Uno')!;
    expect(cr.eliminado).toEqual(['fue muy bueno']);
    expect(cr.insertado).toEqual(['aumentó 12 %']);
    expect(cr.antes).toBe('El rendimiento fue muy bueno con riego.');
    expect(cr.despues).toBe('El rendimiento aumentó 12 % con riego.');
    expect(a.parrafosAceptados[1]).toBe('El rendimiento aumentó 12 % con riego.');

    // roles propuestos y observaciones
    const fuente: Fuente = { id: 'F1', nombre: 'revisado.docx', tipo: 'docx', rol: 'revisor', anotaciones: a };
    const autores = autoresDe([fuente]);
    expect(autores.find((x) => x.nombre === 'Revisor Uno')!.esRevisor).toBe(true);
    const revisores = new Set(['Revisor Uno']);
    const obs = construirObservaciones([fuente], revisores, dividirEnObservaciones);
    expect(obs.map((o) => o.origen)).toEqual(['comentario', 'cambio']);
    expect(obs[0].respuestas?.[0].texto).toContain('Portoviejo');
    expect(obs[0].contexto).toBe('la provincia de Manabí');
  });

  it('en el documento corregido, autores que solo responden o solo cambian se proponen como estudiantes', async () => {
    const a = await leerAnotaciones(await docx(`<w:p>${r('Hola ')}${ins('Ana Estudiante', 'mundo')}</w:p>`));
    const f: Fuente = { id: 'F1', nombre: 'corregido.docx', tipo: 'docx', rol: 'corregido', anotaciones: a };
    expect(autoresDe([f])[0].esRevisor).toBe(false);
    expect(cambiosDelEstudiante([f], new Set())[0]).toContain('insertó «mundo»');
  });
});

describe('evaluación sin IA de cambios propuestos', () => {
  const cambio = { autor: 'R', fecha: null, antes: 'El rendimiento fue muy bueno con riego por goteo en la zona.', despues: 'El rendimiento aumentó 12 % con riego por goteo en la zona.', eliminado: ['fue muy bueno'], insertado: ['aumentó 12 %'] };
  const obs = { id: 'O1', origen: 'cambio' as const, fuente: 'x', autor: 'R', texto: '', cambio, incluir: true };
  it('atendida si el texto propuesto está en el documento', () => {
    expect(evaluarLocal(obs, ['Introducción', 'El rendimiento aumentó 12 % con riego por goteo en la zona.']).veredicto).toBe('atendida');
  });
  it('no atendida si el párrafo sigue igual', () => {
    const e = evaluarLocal(obs, ['El rendimiento fue muy bueno con riego por goteo en la zona.']);
    expect(e.veredicto).toBe('no_atendida');
    expect(e.parrafos).toEqual([1]);
  });
  it('no atendida si el cambio sigue pendiente en el documento corregido', () => {
    expect(evaluarLocal({ ...obs, pendienteEnCorregido: true }, []).veredicto).toBe('no_atendida');
  });
});

describe('división de informes en observaciones', () => {
  it('separa una lista numerada de un correo y descarta saludos', () => {
    const t = `Estimado Ing.:\n\nRevisado el documento, tengo las siguientes observaciones:\n1. Corregir el título, debe tener menos de 20 palabras.\n2. En la página 12, la tabla 3 no tiene fuente\n   y debe citarse en el texto.\n3) Actualizar las referencias anteriores a 2015.\n\nAtentamente,\nDr. Pérez`;
    const obs = dividirEnObservaciones(t);
    expect(obs).toHaveLength(3);
    expect(obs[1]).toBe('En la página 12, la tabla 3 no tiene fuente y debe citarse en el texto.');
  });
});

describe('cliente Gemini (simulado)', () => {
  const respuesta = (estado: number, cuerpo: unknown): Response => new Response(JSON.stringify(cuerpo), { status: estado, headers: { 'Content-Type': 'application/json' } });

  it('filtra y ordena los modelos de texto', async () => {
    const f = vi.fn(async () => respuesta(200, { models: [
      { name: 'models/gemini-2.5-flash', displayName: 'Gemini 2.5 Flash', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/gemini-3.5-flash', displayName: 'Gemini 3.5 Flash', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/gemini-embedding-001', supportedGenerationMethods: ['embedContent'] },
      { name: 'models/gemini-3.1-flash-tts-preview', supportedGenerationMethods: ['generateContent'] },
    ] }));
    const m = await listarModelos('k', f as unknown as typeof fetch);
    expect(m.map((x) => x.id)).toEqual(['gemini-3.5-flash', 'gemini-2.5-flash']);
  });

  it('traduce una clave inválida a un mensaje claro', async () => {
    const f = vi.fn(async () => respuesta(400, { error: { message: 'API key not valid. Please pass a valid API key.', status: 'INVALID_ARGUMENT' } }));
    await expect(listarModelos('k', f as unknown as typeof fetch)).rejects.toThrow(/no es válida/);
  });

  it('reintenta tras un 429 y devuelve el JSON', async () => {
    let n = 0;
    const f = vi.fn(async () => (n++ === 0
      ? respuesta(429, { error: { status: 'RESOURCE_EXHAUSTED', details: [{ retryDelay: '3s' }] } })
      : respuesta(200, { candidates: [{ content: { parts: [{ text: 'pensando', thought: true }, { text: '{"ok":true}' }] }, finishReason: 'STOP' }] })));
    const esperas: number[] = [];
    const r = await generarJSON<{ ok: boolean }>('k', 'gemini-3.5-flash', { sistema: 's', usuario: 'u', esquema: {}, f: f as unknown as typeof fetch, esperar: async (ms) => { esperas.push(ms); }, alEsperar: () => {} });
    expect(r.ok).toBe(true);
    expect(esperas).toEqual([3000]);
  });

  it('marca las citas que no están literalmente en el documento', async () => {
    const parrafos = ['Introducción', 'El área de estudio fue el cantón Portoviejo, provincia de Manabí.'];
    const f = vi.fn(async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body)) as { contents: { parts: { text: string }[] }[] };
      expect(body.contents[0].parts[0].text).toContain('[2] El área de estudio');
      return respuesta(200, { candidates: [{ content: { parts: [{ text: JSON.stringify({ resultados: [
        { id: 'O1', veredicto: 'atendida', parrafos: [2], cita: 'el cantón Portoviejo, provincia de Manabí', justificacion: 'Se indicó el cantón.' },
        { id: 'O2', veredicto: 'atendida', parrafos: [2], cita: 'coordenadas 1°03′S 80°27′O', justificacion: 'Inventada.' },
      ] }) }] } }] });
    });
    const obs = ['O1', 'O2', 'O3'].map((id) => ({ id, origen: 'informe' as const, fuente: 'x', autor: null, texto: 'Indique el cantón', incluir: true }));
    const { evaluaciones } = await evaluarConIA('k', ['m'], obs, parrafos, [], () => {}, { f: f as unknown as typeof fetch });
    expect(evaluaciones[0].citaVerificada).toBe(true);
    expect(evaluaciones[1].citaVerificada).toBe(false);
    expect(evaluaciones[2].veredicto).toBe('sin_evaluar');
  });

  it('reintenta ante un error del servidor de Google (503)', async () => {
    let n = 0;
    const f = vi.fn(async () => (n++ < 2
      ? respuesta(503, { error: { code: 503, status: 'UNAVAILABLE', message: 'The model is overloaded.' } })
      : respuesta(200, { candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }] })));
    const esperas: number[] = [];
    const r = await generarJSON<{ ok: boolean }>('k', 'm', { sistema: 's', usuario: 'u', esquema: {}, f: f as unknown as typeof fetch, esperar: async (ms) => { esperas.push(ms); } });
    expect(r.ok).toBe(true);
    expect(esperas).toEqual([3000, 8000]);
  });

  const obsIA = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `O${i + 1}`, origen: 'informe' as const, fuente: 'x', autor: null, texto: 'Indique el cantón', incluir: true }));
  const okPara = (init: RequestInit): Response => {
    const u = (JSON.parse(String(init.body)) as { contents: { parts: { text: string }[] }[] }).contents[0].parts[0].text;
    const ids = [...u.matchAll(/^id: (O\d+)$/gm)].map((m) => m[1]);
    return respuesta(200, { candidates: [{ content: { parts: [{ text: JSON.stringify({ resultados: ids.map((id) => ({ id, veredicto: 'atendida', parrafos: [1], cita: '', justificacion: 'ok' })) }) }] } }] });
  };

  it('pasa al modelo alternativo si el elegido sigue fallando y continúa con él', async () => {
    const llamados: string[] = [];
    const f = vi.fn(async (url: string, init: RequestInit) => {
      llamados.push(url.includes('modelo-a') ? 'a' : 'b');
      return url.includes('modelo-a') ? respuesta(503, { error: { status: 'UNAVAILABLE' } }) : okPara(init);
    });
    const cambios: string[] = [];
    const r = await evaluarConIA('k', ['modelo-a', 'modelo-b'], obsIA(20), ['Texto'], [], () => {}, {
      f: f as unknown as typeof fetch, esperar: async () => {}, esperasServidor: [1], alCambiarModelo: (de, a) => cambios.push(`${de}>${a}`),
    });
    expect(r.fallo).toBeNull();
    expect(r.modelosUsados).toEqual(['modelo-b']);
    expect(cambios).toEqual(['modelo-a>modelo-b']);
    expect(llamados).toEqual(['a', 'a', 'b', 'b']); // 2.º lote va directo al modelo que respondió
    expect(r.evaluaciones.every((e) => e.veredicto === 'atendida')).toBe(true);
  });

  it('si ningún modelo responde, conserva lo evaluado y deja el resto pendiente', async () => {
    let n = 0;
    const f = vi.fn(async (_url: string, init: RequestInit) => (n++ === 0 ? okPara(init) : respuesta(500, { error: { status: 'INTERNAL' } })));
    const r = await evaluarConIA('k', ['a', 'b'], obsIA(20), ['Texto'], [], () => {}, { f: f as unknown as typeof fetch, esperar: async () => {}, esperasServidor: [] });
    expect(r.fallo).toMatch(/servidor de Google/);
    expect(r.evaluaciones).toHaveLength(20);
    expect(r.evaluaciones.filter((e) => e.veredicto === 'atendida')).toHaveLength(15);
    expect(r.sinEvaluar).toBe(5);
  });

  it('una clave inválida no cambia de modelo', async () => {
    const f = vi.fn(async () => respuesta(400, { error: { message: 'API key not valid.', status: 'INVALID_ARGUMENT' } }));
    const r = await evaluarConIA('k', ['a', 'b'], obsIA(2), ['Texto'], [], () => {}, { f: f as unknown as typeof fetch });
    expect(f).toHaveBeenCalledTimes(1);
    expect(r.fallo).toMatch(/no es válida/);
  });

  it('acepta citas con elipsis', () => {
    const doc = normalizarTexto('Se tomaron 30 muestras de suelo en cada parcela y se analizaron en el laboratorio de la UTM.');
    expect(citaEnDocumento('Se tomaron 30 muestras de suelo ... analizaron en el laboratorio', doc)).toBe(true);
  });
});
