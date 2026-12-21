import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { leerDocx } from '../src/lector/docx';
import { obtenerPerfil } from '../src/perfiles';
import { revisar } from '../src/reglas';
import { ANIO, idsHallazgos, leerFixture, revisarFixture } from './ayudas';

describe('documentos correctos: sin hallazgos', () => {
  for (const f of ['anteproyecto_proyecto_ok.docx', 'anteproyecto_articulo_ok.docx', 'informe_final_ok.docx', 'informe_final_articulo_ok.docx']) {
    it(f, async () => {
      const r = await revisarFixture(f);
      expect(r.conteo.critico, JSON.stringify(r.hallazgos.map((h) => h.id))).toBe(0);
      expect(idsHallazgos(r)).toEqual([]);
      expect(r.semaforo).toBe('verde');
    });
  }
});

describe('variantes con un error conocido: cada una dispara exactamente su regla', () => {
  const casos: [string, string[]][] = [
    ['ante_margenes.docx', ['formato.margenes']],
    ['ante_arial.docx', ['formato.fuente']],
    ['ante_interlineado.docx', ['formato.interlineado']],
    ['ante_sin_justificacion.docx', ['estructura.justificacion']],
    // 10 referencias antiguas: además incumple el total, el porcentaje reciente y las citas del marco teórico (consecuencia directa)
    ['ante_refs_viejas.docx', ['citas.marco_teorico', 'citas.marco_teorico_recientes5', 'refs.recientes10', 'refs.total']],
    ['ante_objetivo_mal.docx', ['contenido.objetivos']],
    ['ante_titulo_largo.docx', ['portada.titulo_longitud']],
    ['ante_cita_huerfana.docx', ['citas.sin_referencia']],
    ['ante_titulos_mayusculas.docx', ['formato.titulos_mayusculas']],
    ['ante_articulo_sin_revistas.docx', ['contenido.revistas']],
    ['informe_sin_paginacion.docx', ['formato.paginacion_pie']],
    ['informe_conclusiones_sin_pagina_nueva.docx', ['formato.pagina_nueva']],
    ['informe_resumen_largo.docx', ['contenido.resumen_palabras']],
    ['informe_tabla_sin_titulo.docx', ['formato.tablas_titulo']],
    ['informe_anexos_numerados.docx', ['formato.anexos_paginacion']],
    ['informe_articulo_sin_constancia.docx', ['estructura.constancia_aceptacion']],
  ];
  for (const [archivo, esperados] of casos) {
    it(`${archivo} -> ${esperados.join(', ')}`, async () => {
      const r = await revisarFixture(archivo);
      expect(idsHallazgos(r)).toEqual([...esperados].sort());
    });
  }

  it('portada sin "Anteproyecto": el perfil de anteproyecto marca portada.leyenda', async () => {
    const r = await revisarFixture('ante_portada_sin_anteproyecto.docx', obtenerPerfil('anteproyecto', 'proyecto'));
    expect(idsHallazgos(r)).toEqual(['portada.leyenda']);
  });
});

describe('hallazgos: contenido mínimo exigido', () => {
  it('cada hallazgo trae severidad, norma citada y cómo corregir', async () => {
    const r = await revisarFixture('ante_refs_viejas.docx');
    expect(r.hallazgos.length).toBeGreaterThan(0);
    for (const h of r.hallazgos) {
      expect(['critico', 'importante', 'sugerencia']).toContain(h.severidad);
      expect(h.norma).toMatch(/Instructivo FIAG/);
      expect(h.comoCorregir.length).toBeGreaterThan(10);
      expect(h.mensaje.length).toBeGreaterThan(10);
    }
    expect(r.semaforo).toBe('rojo');
  });

  it('el año actual es inyectable: con otro año cambian los resultados de antigüedad', async () => {
    const doc = await leerDocx(leerFixture('anteproyecto_proyecto_ok.docx'));
    const p = obtenerPerfil('anteproyecto', 'proyecto');
    expect(revisar(doc, p, { anioActual: ANIO }).hallazgos).toHaveLength(0);
    const futuro = revisar(doc, p, { anioActual: 2040 });
    expect(futuro.hallazgos.map((h) => h.id)).toContain('refs.recientes10');
  });
});

describe('extensión total', () => {
  it('usa docProps/app.xml <Pages> cuando existe y lo indica como fuente', async () => {
    const zip = await JSZip.loadAsync(leerFixture('anteproyecto_proyecto_ok.docx'));
    zip.file('docProps/app.xml', '<?xml version="1.0"?><Properties><Pages>20</Pages></Properties>');
    const buf = await zip.generateAsync({ type: 'uint8array' });
    const doc = await leerDocx(buf);
    expect(doc.paginasApp).toBe(20);
    const r = revisar(doc, obtenerPerfil('anteproyecto', 'proyecto'), { anioActual: ANIO });
    const h = r.hallazgos.find((x) => x.id === 'extension.total');
    expect(h).toBeDefined();
    expect(h!.severidad).toBe('importante');
    expect(h!.estimado).toBe(false);
    expect(h!.mensaje).toContain('app.xml');
    expect(h!.mensaje).toContain('19'); // 20 páginas menos la portada
  });

  it('sin conteo de páginas la extensión es estimada y de severidad sugerencia', async () => {
    const r = await revisarFixture('ante_sin_justificacion.docx'); // sigue dentro del rango
    const v = r.verificaciones.find((x) => x.id === 'extension.total')!;
    expect(v.detalle).toMatch(/estimaci/i);
  });
});

describe('archivos reexportados por LibreOffice (robustez del lector)', () => {
  // LibreOffice convierte el interlineado "múltiple 1,5" en "exacto", por lo que se esperan avisos de interlineado,
  // pero la estructura, las referencias y el contenido deben seguir detectándose igual.
  for (const f of ['lo_ante.docx', 'lo_informe.docx']) {
    it(`${f}: se lee, se clasifica y la estructura/referencias/contenido no cambian`, async () => {
      const r = await revisarFixture(f);
      const ids = idsHallazgos(r).filter((i) => !i.includes('interlineado'));
      expect(ids).toEqual([]);
    });
  }
});
