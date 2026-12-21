import { describe, expect, it } from 'vitest';
import { clasificar } from '../src/clasificador';
import { abrir } from './ayudas';

describe('clasificación por portada', () => {
  const casos: [string, string, string][] = [
    ['anteproyecto_proyecto_ok.docx', 'anteproyecto', 'proyecto'],
    ['anteproyecto_articulo_ok.docx', 'anteproyecto', 'articulo'],
    ['informe_final_ok.docx', 'informe_final', 'proyecto'],
    ['informe_final_articulo_ok.docx', 'informe_final', 'articulo'],
  ];
  for (const [f, tipo, mod] of casos) {
    it(`${f} -> ${tipo}/${mod}`, async () => {
      const c = clasificar(await abrir(f));
      expect(c.tipo).toBe(tipo);
      expect(c.modalidad).toBe(mod);
      expect(c.confianzaTipo).toBe('alta');
      expect(c.confianzaModalidad).toBe('alta');
    });
  }

  it('portada sin "Anteproyecto": se detecta informe final pero con confianza baja (la estructura es de anteproyecto)', async () => {
    const c = clasificar(await abrir('ante_portada_sin_anteproyecto.docx'));
    expect(c.tipo).toBe('informe_final');
    expect(c.confianzaTipo).toBe('baja');
    expect(c.evidencias.join(' ')).toMatch(/estructura/i);
  });
});
