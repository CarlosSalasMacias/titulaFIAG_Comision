import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { clasificar } from '../src/clasificador';
import { leerDocx } from '../src/lector/docx';
import type { Documento } from '../src/lector/tipos';
import { obtenerPerfil, type Perfil } from '../src/perfiles';
import { revisar, type ResultadoRevision } from '../src/reglas';

export const DIR_FIXTURES = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');
export const ANIO = 2026; // año fijo para que las pruebas sean reproducibles

export function leerFixture(nombre: string): Buffer {
  return readFileSync(join(DIR_FIXTURES, nombre));
}

export async function abrir(nombre: string): Promise<Documento> {
  return leerDocx(leerFixture(nombre), nombre);
}

export async function revisarFixture(nombre: string, perfil?: Perfil): Promise<ResultadoRevision> {
  const doc = await abrir(nombre);
  const c = clasificar(doc);
  const p = perfil ?? obtenerPerfil(c.tipo!, c.modalidad!);
  return revisar(doc, p, { anioActual: ANIO });
}

/** Ids de las reglas que producen hallazgos. */
export function idsHallazgos(r: ResultadoRevision): string[] {
  return [...new Set(r.hallazgos.map((h) => h.id))].sort();
}
