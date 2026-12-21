/** Generador determinista de texto en español (agronomía) y de referencias sintéticas para las pruebas. */

const BASES = [
  'la fertilización orgánica mejora de manera sostenida las propiedades físicas y biológicas del suelo agrícola',
  'el manejo integrado de nutrientes reduce la dependencia de insumos de síntesis química en sistemas de pequeña escala',
  'la disponibilidad de agua durante el ciclo del cultivo determina en buena parte el rendimiento final de la cosecha',
  'las condiciones climáticas de la zona centro de Manabí favorecen la producción de cultivos de ciclo corto',
  'la materia orgánica incrementa la capacidad de intercambio catiónico y la retención de humedad en suelos franco arenosos',
  'los productores de la zona han adoptado de forma gradual prácticas de conservación de suelos y de rotación de cultivos',
  'la variabilidad espacial de las propiedades del suelo exige un muestreo representativo antes de planificar las enmiendas',
  'el uso de abonos verdes y residuos de cosecha aporta nitrógeno y carbono sin elevar de manera significativa los costos',
  'la eficiencia en el uso del agua se incrementa cuando se combinan coberturas vegetales con riego localizado',
  'la evaluación del desempeño agronómico requiere variables de crecimiento, rendimiento y calidad medidas con protocolos estandarizados',
  'las pérdidas poscosecha representan una proporción importante de la producción en los sistemas campesinos de la región',
  'el diagnóstico participativo con los agricultores permite identificar limitaciones técnicas y oportunidades de mejora productiva',
  'la sostenibilidad de los agroecosistemas depende del equilibrio entre la productividad, la conservación y la rentabilidad',
  'los diseños experimentales en bloques completos al azar facilitan el control de la variabilidad ambiental entre las unidades de estudio',
  'el análisis estadístico de los datos se realiza mediante pruebas de comparación de medias con un nivel de significancia del cinco por ciento',
  'la información disponible a escala local es todavía limitada, lo que justifica generar evidencia propia para la toma de decisiones',
  'la calidad del compost depende de la relación carbono nitrógeno de los materiales y del control de la humedad y la temperatura',
  'la incorporación de microorganismos benéficos puede acelerar la descomposición y mejorar la disponibilidad de fósforo',
  'los resultados reportados en ambientes tropicales muestran respuestas diferenciadas según la especie y la dosis aplicada',
  'la adopción de tecnologías por parte de los productores se relaciona con su costo, su facilidad de uso y los beneficios percibidos',
];

export const APELLIDOS = ['Álvarez', 'Barrera', 'Cedeño', 'Delgado', 'Espinoza', 'Falcones', 'Giler', 'Hidalgo', 'Intriago', 'Jaramillo',
  'Loor', 'Mendoza', 'Navarrete', 'Párraga', 'Quiroz', 'Rivas', 'Saltos', 'Toala', 'Vera', 'Zambrano', 'Alcívar', 'Bravo', 'Cañarte',
  'Dueñas', 'Escobar', 'Flores', 'Guerrero', 'Herrera', 'Ibarra', 'Lucas', 'Moreira', 'Nieto', 'Ortiz', 'Pico', 'Quijije', 'Reyes',
  'Solórzano', 'Torres', 'Ureta', 'Villamar'];

const REVISTAS = ['Ciencia y Tecnología Agropecuaria', 'Revista Terra Latinoamericana', 'Agronomía Colombiana', 'Scientia Agropecuaria', 'Chilean Journal of Agricultural Research'];

export interface RefSintetica { i: number; autor1: string; autor2: string; anio: number; texto: { normal: string; revista: string; resto: string; autores: string } }

export function referencias(n: number, anios: number[]): RefSintetica[] {
  return Array.from({ length: n }, (_, i) => {
    const a1 = APELLIDOS[i % APELLIDOS.length];
    const a2 = APELLIDOS[(i + 11) % APELLIDOS.length];
    const anio = anios[i];
    const autores = `${a1}, ${String.fromCharCode(65 + (i % 20))}. ${String.fromCharCode(66 + (i % 20))}., & ${a2}, ${String.fromCharCode(67 + (i % 20))}. (${anio}). `;
    const titulo = `Efecto del manejo agronómico ${i + 1} sobre la productividad de cultivos tropicales. `;
    const revista = REVISTAS[i % REVISTAS.length];
    const resto = `, ${10 + (i % 20)}(${1 + (i % 4)}), ${100 + i}–${112 + i}. https://doi.org/10.1234/agro.${anio}.${100 + i}`;
    return { i, autor1: a1, autor2: a2, anio, texto: { normal: autores + titulo, revista, resto, autores } };
  });
}

/** Forma de cita rotativa. */
export function cita(r: RefSintetica, forma: number): { tipo: 'par' | 'nar'; txt: string } {
  switch (forma % 3) {
    case 0: return { tipo: 'par', txt: `(${r.autor1} y ${r.autor2}, ${r.anio})` };
    case 1: return { tipo: 'nar', txt: `${r.autor1} y ${r.autor2} (${r.anio})` };
    default: return { tipo: 'par', txt: `(${r.autor1} et al., ${r.anio})` };
  }
}

let contador = 0;
const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** Genera párrafos hasta alcanzar ~`chars` caracteres; usa cada cita al menos una vez (si hay oraciones suficientes). */
export function parrafos(chars: number, citas: RefSintetica[] = [], oracionesPorParrafo = 5): string[] {
  const res: string[] = [];
  let actual: string[] = [];
  let total = 0; let k = 0; let ci = 0;
  while (total < chars || ci < citas.length) {
    const base = BASES[(contador++) % BASES.length];
    let oracion: string;
    if (citas.length && k % 2 === 0) {
      const c = cita(citas[ci % citas.length], ci);
      ci++;
      oracion = c.tipo === 'par' ? `${cap(base)} ${c.txt}.` : `Como señalan ${c.txt}, ${base}.`;
    } else oracion = `${cap(base)}.`;
    k++;
    actual.push(oracion);
    total += oracion.length + 1;
    if (actual.length >= oracionesPorParrafo) { res.push(actual.join(' ')); actual = []; }
    if (k > 4000) break;
  }
  if (actual.length) res.push(actual.join(' '));
  return res;
}

export function palabrasLorem(n: number): string {
  const out: string[] = [];
  let i = 0;
  while (out.length < n) { out.push(...BASES[i++ % BASES.length].split(' ')); }
  return cap(out.slice(0, n).join(' ')) + '.';
}
