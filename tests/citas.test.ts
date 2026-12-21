import { describe, expect, it } from 'vitest';
import { analizarEntrada, citaCoincide, extraerCitas } from '../src/reglas/citas';
import { esInfinitivo } from '../src/reglas/contenido';
import { clasificarMayusculas } from '../src/lector/texto';

const claves = (t: string): string[] => extraerCitas(t).map((c) => `${c.clave}|${c.anio}${c.sufijo}`);

describe('casos de un anteproyecto real', () => {
  it('apellido compuesto en cita narrativa', () => {
    expect(claves('Merino Gálvez (2024) elaboró el inventario y Leal Elizondo et al. (2018) propusieron')).toEqual([
      'merino galvez|2024', 'leal elizondo|2018',
    ]);
  });
  it('apellido compuesto con guion o espacio empareja igual', () => {
    const e = analizarEntrada('García-Soria, D., & Abanto, C. (2015). Título. Revista, 24(2), 39–44.');
    expect(citaCoincide(extraerCitas('(García Soria et al., 2015)')[0], e)).toBe(true);
  });
  it('sigla declarada entre corchetes en la entrada', () => {
    const e = analizarEntrada('Intergovernmental Panel on Climate Change [IPCC]. (2019). 2019 refinement. IPCC.');
    expect(citaCoincide(extraerCitas('(IPCC, 2019)')[0], e)).toBe(true);
    expect(citaCoincide(extraerCitas('según el IPCC (2019)')[0], e)).toBe(true);
  });
  it('sigla que coincide con las iniciales del autor corporativo', () => {
    const e = analizarEntrada('Gobierno Autónomo Descentralizado de Portoviejo. (2021). Plan Portoviejo 2035.');
    expect(citaCoincide(extraerCitas('(GAD Portoviejo, 2021)')[0], e)).toBe(true);
  });
  it('FAO citada en español o por sigla y referenciada en inglés', () => {
    const e06 = analizarEntrada('Food and Agriculture Organization of the United Nations. (2006). Guidelines for soil description (4.ª ed.). FAO. https://www.fao.org/3/a0541e/a0541e.pdf');
    const e17 = analizarEntrada('Food and Agriculture Organization of the United Nations. (2017). Voluntary guidelines for sustainable soil management. FAO.');
    expect(citaCoincide(extraerCitas('(FAO, 2006)')[0], e06)).toBe(true);
    expect(citaCoincide(extraerCitas('(Organización de las Naciones Unidas para la Alimentación y la Agricultura [FAO], 2017)')[0], e17)).toBe(true);
    expect(citaCoincide(extraerCitas('según la FAO (2017)')[0], e17)).toBe(true);
    expect(citaCoincide(extraerCitas('(FAO, 2006)')[0], e17)).toBe(false); // el año sigue contando
  });
  it('una persona no empareja por iniciales', () => {
    const e = analizarEntrada('Fernández-Paz, J., Cortés, A. J., & Mejía, M. S. (2021). Rootstock. Frontiers, 12.');
    expect(citaCoincide(extraerCitas('(FCM, 2021)')[0], e)).toBe(false);
  });
});

describe('extracción de citas APA', () => {
  it('parentética simple, dos autores, et al., múltiples y sufijos', () => {
    expect(claves('Texto (Pérez, 2020) y (López y Díaz, 2019) y (Gómez et al., 2021; Ruiz & Soto, 2018a).')).toEqual([
      'perez|2020', 'lopez|2019', 'gomez|2021', 'ruiz|2018a',
    ]);
  });
  it('narrativa', () => {
    expect(claves('Según Pérez (2020), y como indican López y Díaz (2019) o Gómez et al. (2021), se observa.')).toEqual([
      'perez|2020', 'lopez|2019', 'gomez|2021',
    ]);
  });
  it('s.f., en prensa, prefijos y páginas', () => {
    expect(claves('(FAO, s.f.) (Vera, en prensa) (ver Mora, 2017, p. 5)')).toEqual(['fao|s.f.', 'vera|en prensa', 'mora|2017']);
  });
  it('no confunde fechas ni años sueltos con citas', () => {
    expect(claves('Se sembró el 12 de mayo (2020) y en el año 2021 se cosechó (véase la Tabla 2).')).toEqual([]);
  });
  it('empareja cita y entrada por primer apellido + año normalizando tildes', () => {
    const e = analizarEntrada('Álvarez, A. B., & Mendoza, C. (2025). Título del trabajo. Revista, 1(2), 3–4. https://doi.org/10.1/x');
    const [c] = extraerCitas('(Alvarez y Mendoza, 2025)');
    expect(citaCoincide(c, e)).toBe(true);
    expect(citaCoincide(extraerCitas('(Alvarez, 2024)')[0], e)).toBe(false);
    expect(citaCoincide(extraerCitas('(Alva, 2025)')[0], e)).toBe(false);
  });
});

describe('objetivos y mayúsculas', () => {
  it('verbos en infinitivo', () => {
    for (const t of ['Evaluar el efecto', 'Determinar la dosis', 'Describir los procesos', '1. Analizar datos', 'a) Medir variables', 'Contribuir al desarrollo', 'Compararse con el testigo']) {
      expect(esInfinitivo(t).ok, t).toBe(true);
    }
    for (const t of ['Determinación de la dosis', 'Evaluación del efecto', 'El análisis de', 'Estudio de caso']) {
      expect(esInfinitivo(t).ok, t).toBe(false);
    }
  });
  it('mayúsculas de títulos', () => {
    expect(clasificarMayusculas('Marco teórico')).toBe('oracion');
    expect(clasificarMayusculas('Efecto de la fertilización sobre Zea mays en Manabí')).toBe('oracion');
    expect(clasificarMayusculas('MARCO TEÓRICO')).toBe('mayusculas');
    expect(clasificarMayusculas('Efecto De La Fertilización Orgánica Sobre El Rendimiento')).toBe('titulo');
  });
});

describe('apellidos con partícula en minúscula', () => {
  it('«de Wildt» empareja con su cita', () => {
    const e = analizarEntrada('de Wildt, K. K., & Meijers, M. H. C. (2023). Time spent on separating waste. Journal, 1, 2.');
    expect(citaCoincide(extraerCitas('(de Wildt & Meijers, 2023)')[0], e)).toBe(true);
    expect(citaCoincide(extraerCitas('De Wildt y Meijers (2023) demostraron')[0], e)).toBe(true);
  });
});

describe('títulos de sección con variantes reales', () => {
  it('ignora una aclaración entre paréntesis y acepta «Marco metodológico»', async () => {
    const { coincideSinonimo } = await import('../src/lector/segmentar');
    expect(coincideSinonimo('referencias (apa 7)', ['referencias'])).toBe(true);
    expect(coincideSinonimo('marco metodologico', ['metodologia', 'marco metodologico'])).toBe(true);
  });
});
