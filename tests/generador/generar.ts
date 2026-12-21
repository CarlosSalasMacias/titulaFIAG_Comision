/**
 * Genera los .docx sintéticos de prueba en tests/fixtures.
 * Uso: npx tsx tests/generador/generar.ts
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { construirDocx, type Opciones } from './docx-builder';

export interface Fixture { archivo: string; opciones: Partial<Opciones> }

const ARTICULO: Partial<Opciones> = { modalidad: 'articulo' };

export const FIXTURES: Fixture[] = [
  // correctos
  { archivo: 'anteproyecto_proyecto_ok.docx', opciones: {} },
  { archivo: 'anteproyecto_articulo_ok.docx', opciones: ARTICULO },
  { archivo: 'informe_final_ok.docx', opciones: { tipo: 'informe' } },
  { archivo: 'informe_final_articulo_ok.docx', opciones: { tipo: 'informe', ...ARTICULO } },
  { archivo: 'informe_articulo_sin_constancia.docx', opciones: { tipo: 'informe', ...ARTICULO, omitir: ['constancia_aceptacion'] } },
  // variantes del anteproyecto (proyecto)
  { archivo: 'ante_margenes.docx', opciones: { margenIzq: 1701 } },
  { archivo: 'ante_arial.docx', opciones: { fuente: 'Arial' } },
  { archivo: 'ante_interlineado.docx', opciones: { interlineado: 240 } },
  { archivo: 'ante_sin_justificacion.docx', opciones: { omitir: ['justificacion'] } },
  { archivo: 'ante_refs_viejas.docx', opciones: { refsViejas: true } },
  { archivo: 'ante_objetivo_mal.docx', opciones: { objetivoGeneral: 'Determinación del efecto de la fertilización orgánica sobre el rendimiento del maíz.' } },
  { archivo: 'ante_titulo_largo.docx', opciones: { titulo: 'Efecto de la fertilización orgánica con compost bocashi y humus de lombriz sobre el rendimiento y la calidad del cultivo de maíz duro en la zona centro del cantón Santa Ana provincia de Manabí Ecuador' } },
  { archivo: 'ante_cita_huerfana.docx', opciones: { citaHuerfana: true } },
  { archivo: 'ante_portada_sin_anteproyecto.docx', opciones: { portadaLeyenda: 'Trabajo de titulación' } },
  { archivo: 'ante_titulos_mayusculas.docx', opciones: { titulosMayusculas: true } },
  // artículo
  { archivo: 'ante_articulo_sin_revistas.docx', opciones: { ...ARTICULO, sinRevistas: true } },
  // variantes del informe
  { archivo: 'informe_sin_paginacion.docx', opciones: { tipo: 'informe', sinPaginacion: true } },
  { archivo: 'informe_conclusiones_sin_pagina_nueva.docx', opciones: { tipo: 'informe', conclusionesSinPaginaNueva: true } },
  { archivo: 'informe_resumen_largo.docx', opciones: { tipo: 'informe', resumenPalabras: 350 } },
  { archivo: 'informe_tabla_sin_titulo.docx', opciones: { tipo: 'informe', tablaSinTitulo: true } },
  { archivo: 'informe_anexos_numerados.docx', opciones: { tipo: 'informe', anexosNumerados: true } },
];

export async function generarTodos(dir: string): Promise<string[]> {
  mkdirSync(dir, { recursive: true });
  const out: string[] = [];
  for (const f of FIXTURES) {
    const buf = await construirDocx(f.opciones);
    writeFileSync(join(dir, f.archivo), buf);
    out.push(f.archivo);
  }
  return out;
}

const aqui = dirname(fileURLToPath(import.meta.url));
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  generarTodos(join(aqui, '..', 'fixtures')).then((l) => console.log(`Generados ${l.length} archivos en tests/fixtures`));
}
