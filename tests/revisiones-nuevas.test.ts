import { describe, expect, it } from 'vitest';
import { leerDocx } from '../src/lector/docx';
import { segmentar } from '../src/lector/segmentar';
import { clasificarMayusculas } from '../src/lector/texto';
import { obtenerPerfil, todosLosSinonimos } from '../src/perfiles';
import { revisar } from '../src/reglas';
import { analizarEntrada, citaCoincide, extraerCitas } from '../src/reglas/citas';
import { extraerObjetivos } from '../src/reglas/contenido';
import { docxDesdeCuerpo, p } from './docx-crudo';

const H1 = '<w:pStyle w:val="Ttulo1"/><w:pageBreakBefore/>';
const H2 = '<w:pStyle w:val="Ttulo2"/>';
const SANGRIA = '<w:ind w:firstLine="680"/>'; // 1,2 cm
const PROSA = 'La sombra arbórea regula la temperatura del dosel y favorece la producción del café en el sistema agroforestal estudiado.';
const leer = async (cuerpo: string) => leerDocx(await docxDesdeCuerpo(cuerpo), 'x.docx');
const informe = obtenerPerfil('informe_final', 'proyecto');
const anteproyecto = obtenerPerfil('anteproyecto', 'proyecto');

const PORTADA_INF = p('Trabajo de titulación. Presentado como requisito para la obtención del título de Ingeniero Agrónomo') + p('TEMA: Efecto de la sombra arbórea en el café');
const PORTADA_ANT = p('Anteproyecto de Trabajo de titulación') + p('TEMA: Efecto de la sombra arbórea en el café');
const objetivos = (general: string, esp: string[]) => p('2. Objetivos', H1) + p('2.1. Objetivo General', H2) + p(general) + p('2.2. Objetivos específicos', H2) + esp.map((e) => p(e)).join('');

describe('textos de ejemplo de la plantilla en las certificaciones', () => {
  it('avisa en la del Tribunal y no en una certificación completa', async () => {
    const doc = await leer(PORTADA_INF
      + p('Certificación del tutor', H1) + p('Quien suscribe, Ing. Julio Pérez, Ph. D., certifica el trabajo.') + p('_______________') + p('Ing. Julio Pérez, Ph. D.')
      + p('Certificación del tribunal de defensa', H1) + p('Aprobamos la sustentación del trabajo.') + p('_______________') + p('Apellidos y nombres (máximo grado académico)') + p('Presidente del Tribunal'));
    const r = revisar(doc, informe, { anioActual: 2026 });
    const h = r.hallazgos.filter((x) => x.id.startsWith('contenido.plantilla'));
    expect(h.map((x) => x.id)).toEqual(['contenido.plantilla_certificacion_tribunal']);
    expect(h[0].severidad).toBe('sugerencia');
    expect(h[0].mensaje).toContain('Apellidos y nombres');
  });
});

describe('párrafos sueltos sin sangría', () => {
  it('con más del 95 % correcto, avisa como sugerencia del párrafo que falta', async () => {
    const cuerpo = PORTADA_INF + p('Introducción', H1) + Array.from({ length: 30 }, () => p(PROSA, SANGRIA)).join('') + p(PROSA) + p('Nota. Elaborado por los autores a partir de los datos de campo del ensayo.');
    const r = revisar(await leer(cuerpo), informe, { anioActual: 2026 });
    const h = r.hallazgos.filter((x) => x.id === 'formato.sangria');
    expect(h).toHaveLength(1);
    expect(h[0].severidad).toBe('sugerencia');
    expect(h[0].mensaje).toMatch(/^Un párrafo no tiene/);
  });
});

describe('anexos rotulados en orden', () => {
  it('detecta un salto en la numeración de los anexos', async () => {
    const cuerpo = PORTADA_INF + p('Anexos', H1) + p('Anexo 1. Toma de muestras en campo.', H2) + p('Anexo 3. Resultados de laboratorio.', H2);
    const r = revisar(await leer(cuerpo), informe, { anioActual: 2026 });
    expect(r.hallazgos.find((x) => x.id === 'formato.anexos_rotulos')?.mensaje).toContain('Anexo 1, Anexo 3');
  });
});

describe('tema y objetivos iguales a los del anteproyecto', () => {
  const esp = ['Caracterizar las condiciones de sombra del sistema agroforestal.', 'Determinar la influencia de la sombra en el rendimiento del café.'];
  const general = 'Evaluar el efecto de la sombra arbórea en el café.';
  it('sin anteproyecto la verificación queda como no evaluable', async () => {
    const r = revisar(await leer(PORTADA_INF + objetivos(general, esp)), informe, { anioActual: 2026 });
    expect(r.verificaciones.find((v) => v.id === 'contenido.objetivos_anteproyecto')?.noEvaluable).toBe(true);
  });
  it('iguales (aunque cambie la puntuación): sin hallazgos; un objetivo cambiado: hallazgo con el texto aprobado', async () => {
    const ant = await leer(PORTADA_ANT + objetivos(general, esp));
    const igual = revisar(await leer(PORTADA_INF + objetivos(general.replace('.', ''), esp)), informe, { anioActual: 2026, anteproyecto: ant });
    expect(igual.hallazgos.filter((x) => /anteproyecto$/.test(x.id))).toEqual([]);
    const cambiado = revisar(await leer(PORTADA_INF + objetivos(general, [esp[0], 'Determinar la influencia de la sombra en la calidad del grano de café.'])), informe, { anioActual: 2026, anteproyecto: ant });
    const h = cambiado.hallazgos.filter((x) => x.id === 'contenido.objetivos_anteproyecto');
    expect(h).toHaveLength(1);
    expect(h[0].mensaje).toContain('rendimiento del café');
  });
  it('un tema distinto en la portada se marca', async () => {
    const ant = await leer(PORTADA_ANT.replace('en el café', 'en el cacao') + objetivos(general, esp));
    const r = revisar(await leer(PORTADA_INF + objetivos(general, esp)), informe, { anioActual: 2026, anteproyecto: ant });
    expect(r.hallazgos.map((x) => x.id)).toContain('contenido.tema_anteproyecto');
  });
});

describe('casos de un segundo anteproyecto real', () => {
  it('rótulos de objetivos numerados («2.1. Objetivo General»)', async () => {
    const doc = await leer(objetivos('Evaluar el efecto de la sombra.', ['Caracterizar la sombra.', 'Determinar el rendimiento.']));
    const o = extraerObjetivos(doc.parrafos);
    expect(o.general.map((x) => x.texto)).toEqual(['Evaluar el efecto de la sombra.']);
    expect(o.especificos).toHaveLength(2);
  });

  it('«3. 5. Agroforestería» es un título de nivel 2; un título principal corto justificado está alineado a la izquierda', async () => {
    const doc = await leer(PORTADA_ANT + p('3. Marco teórico', H1) + p('3. 5. Agroforestería con café', H2) + p('6. Cronograma', H1 + '<w:jc w:val="both"/>'));
    const est = segmentar(doc, todosLosSinonimos());
    expect(est.titulos.find((t) => t.limpio.startsWith('Agroforestería'))?.nivel).toBe(2);
    const r = revisar(doc, anteproyecto, { anioActual: 2026 });
    expect(r.hallazgos.find((x) => x.id === 'formato.titulos')?.mensaje ?? '').not.toMatch(/Cronograma|Agroforestería/);
  });

  it('numeración de títulos repetida', async () => {
    const doc = await leer(PORTADA_ANT + p('4. Metodología', H1) + p('4.1. Área de estudio', H2) + p('4.2. Material genético', H2) + p('4.2. Lugar del trabajo', H2));
    const r = revisar(doc, anteproyecto, { anioActual: 2026 });
    expect(r.hallazgos.find((x) => x.id === 'formato.numeracion_titulos')?.mensaje).toContain('4.2. Lugar del trabajo» repite');
  });

  it('formato «Título»: nombres propios sí, palabras comunes con mayúscula no', () => {
    expect(clasificarMayusculas('Importancia del café en Ecuador y Manabí')).toBe('oracion');
    expect(clasificarMayusculas('Situación en Ecuador')).toBe('oracion');
    expect(clasificarMayusculas('Objetivo General')).toBe('titulo');
    expect(clasificarMayusculas('Marco Teórico')).toBe('titulo');
  });

  it('cita narrativa con lista de autores: «Beer, Muschler, Kass y Somarriba (1997)»', () => {
    const e = analizarEntrada('Beer, J., Muschler, R., Kass, D., & Somarriba, E. (1997). Shade management in coffee and cacao plantations. Agroforestry Systems, 38, 139–164.');
    const [c] = extraerCitas('Beer, Muschler, Kass y Somarriba (1997) señalan que la gestión de la sombra es clave.');
    expect(c.clave).toBe('beer');
    expect(citaCoincide(c, e)).toBe(true);
    const e2 = analizarEntrada('Pérez, J., & López, M. (2020). Café en Manabí. Revista, 1(1), 1–10.');
    const [c2] = extraerCitas('En Ecuador, Pérez y López (2020) describen el cultivo.');
    expect(citaCoincide(c2, e2)).toBe(true);
  });

  it('lista de referencias: «et al.», repetidas y orden alfabético', async () => {
    const refs = ['Beer, J., & Kass, D. (2019). Sombra en café. Revista A, 1(1), 1–10.', 'Chaves, B., et al. (2018). Origen del café. Revista B, 2(1), 1–12.',
      'Sampson, G. (2020). Sistemas diversificados. Revista C, 3(1), 1–9.', 'Santistevan, R. (2021). Impacto del café. Revista D, 4(1), 1–8.',
      'Sampson, G. (2020). Sistemas diversificados. Revista C, 3(1), 1–9.'];
    const texto = p('Introducción', H1) + p('El café es relevante (Beer y Kass, 2019; Chaves et al., 2018; Sampson, 2020; Santistevan, 2021) en la región de estudio.');
    const doc = await leer(PORTADA_ANT + texto + p('Referencias bibliográficas', H1) + refs.map((x) => p(x)).join(''));
    const ids = revisar(doc, anteproyecto, { anioActual: 2026 }).hallazgos.map((x) => x.id);
    expect(ids).toEqual(expect.arrayContaining(['refs.apa_etal', 'refs.repetidas', 'refs.orden']));
  });
});
