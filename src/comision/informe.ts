import { h } from '../ui/dom';
import type { Evaluacion, Observacion, Veredicto } from './tipos';

export const NOMBRE_VEREDICTO: Record<Veredicto, string> = {
  atendida: 'Atendida',
  parcial: 'Parcialmente atendida',
  no_atendida: 'No atendida',
  no_verificable: 'No verificable con el texto',
  sin_evaluar: 'Pendiente de decisión',
};
const SIMBOLO: Record<Veredicto, string> = { atendida: '✔', parcial: '◐', no_atendida: '✖', no_verificable: 'ⓘ', sin_evaluar: '?' };
const ORIGEN = { comentario: 'Comentario en Word', cambio: 'Control de cambios', informe: 'Informe del revisor' } as const;

export interface DatosInforme {
  archivoCorregido: string;
  fuentes: string[];
  observaciones: Observacion[];
  evaluaciones: Map<string, Evaluacion>;
  /** modelo de Gemini usado, o null si fue sin IA */
  modelo: string | null;
  avisos: string[];
  fecha?: Date;
}

function contar(datos: DatosInforme): Record<Veredicto, number> {
  const c: Record<Veredicto, number> = { atendida: 0, parcial: 0, no_atendida: 0, no_verificable: 0, sin_evaluar: 0 };
  for (const o of datos.observaciones) c[datos.evaluaciones.get(o.id)?.veredicto ?? 'sin_evaluar']++;
  return c;
}

function bloqueTexto(titulo: string, texto: string, clase = ''): HTMLElement {
  return h('div', { class: `obs-bloque ${clase}` }, h('span', { class: 'obs-rotulo' }, titulo), h('p', {}, texto));
}

export function renderInformeComision(datos: DatosInforme): HTMLElement {
  const resumen = h('ul', { class: 'resumen-veredictos', role: 'status' });
  const actualizarResumen = (): void => {
    const c = contar(datos);
    resumen.replaceChildren(...(Object.keys(c) as Veredicto[]).filter((k) => c[k] > 0 || k !== 'sin_evaluar')
      .map((k) => h('li', { class: `ver-${k}` }, `${SIMBOLO[k]} ${NOMBRE_VEREDICTO[k]}: ${c[k]}`)));
  };
  actualizarResumen();

  const tarjeta = (o: Observacion, n: number): HTMLElement => {
    const ev = datos.evaluaciones.get(o.id);
    let veredicto: Veredicto = ev?.veredicto ?? 'sin_evaluar';
    const etiqueta = h('span', { class: `veredicto ver-${veredicto}` }, `${SIMBOLO[veredicto]} ${NOMBRE_VEREDICTO[veredicto]}`);
    const art = h('article', { class: `obs ver-borde-${veredicto}` });
    const sel = h('select', { class: 'no-print', 'aria-label': `Decisión sobre la observación ${n}` },
      ...(Object.keys(NOMBRE_VEREDICTO) as Veredicto[]).map((k) => h('option', { value: k }, NOMBRE_VEREDICTO[k])));
    sel.value = veredicto;
    const marcaEditada = h('span', { class: 'nota', hidden: true }, ' (modificado por la comisión)');
    sel.addEventListener('change', () => {
      veredicto = sel.value as Veredicto;
      const actual = datos.evaluaciones.get(o.id) ?? { id: o.id, veredicto, cita: '', parrafos: [], justificacion: '', citaVerificada: null, metodo: 'local' as const };
      datos.evaluaciones.set(o.id, { ...actual, veredicto });
      etiqueta.className = `veredicto ver-${veredicto}`;
      etiqueta.textContent = `${SIMBOLO[veredicto]} ${NOMBRE_VEREDICTO[veredicto]}`;
      art.className = `obs ver-borde-${veredicto}`;
      marcaEditada.hidden = veredicto === ev?.veredicto;
      actualizarResumen();
    });
    const nota = h('textarea', { class: 'nota-comision', rows: '2', placeholder: 'Nota de la comisión (opcional; se incluye en el PDF)', 'aria-label': `Nota de la comisión sobre la observación ${n}` });
    const notaImpresa = h('p', { class: 'solo-print nota-impresa' });
    nota.addEventListener('input', () => { notaImpresa.textContent = nota.value.trim() ? `Nota de la comisión: ${nota.value.trim()}` : ''; });

    art.append(...[
      h('header', { class: 'obs-cab' },
        h('strong', {}, `Observación ${n}`),
        h('span', { class: 'etiqueta' }, ORIGEN[o.origen]),
        h('span', { class: 'nota' }, [o.autor, o.fuente].filter(Boolean).join(' · '))),
      bloqueTexto('Observación del revisor', o.texto, 'obs-texto'),
      o.ubicacionReferida ? bloqueTexto('Ubicación mencionada', o.ubicacionReferida) : null,
      o.cambio ? bloqueTexto('Texto original', o.cambio.antes || '(vacío)') : null,
      o.cambio ? bloqueTexto('Texto propuesto por el revisor', o.cambio.despues || '(párrafo eliminado)') : null,
      !o.cambio && o.contexto ? bloqueTexto('Texto señalado', o.contexto) : null,
      ...(o.respuestas ?? []).map((r) => bloqueTexto(`Respuesta de ${r.autor}`, r.texto, 'obs-respuesta')),
      h('div', { class: 'obs-evaluacion' },
        h('p', { class: 'obs-veredicto' }, etiqueta, marcaEditada, ' ', sel,
          ev ? h('span', { class: 'nota' }, ev.metodo === 'ia' ? ' Propuesta de la IA' : ' Comprobación automática') : null),
        ev?.cita ? h('blockquote', { class: 'evidencia' },
          h('span', { class: 'obs-rotulo' }, `Evidencia en el documento corregido${ev.parrafos.length ? ` (párrafo ${ev.parrafos.join(', ')})` : ''}`),
          h('p', {}, ev.cita.length > 900 ? `${ev.cita.slice(0, 900)}…` : ev.cita)) : null,
        ev?.citaVerificada === false ? h('p', { class: 'aviso' }, '⚠ Esta cita no se encontró literalmente en el documento corregido: verifíquela antes de decidir.') : null,
        ev?.justificacion ? h('p', { class: 'justificacion' }, ev.justificacion) : null,
        nota, notaImpresa),
    ].filter((x): x is HTMLElement => x !== null));
    return art;
  };

  const fecha = datos.fecha ?? new Date();
  return h('section', { class: 'informe', id: 'informe-comision' },
    h('header', { class: 'informe-cab' },
      h('h2', {}, 'Verificación de observaciones de los revisores'),
      h('p', { class: 'meta' }, `Documento corregido: ${datos.archivoCorregido} · Fecha: ${fecha.toLocaleDateString('es-EC')}`),
      h('p', { class: 'meta' }, `Observaciones tomadas de: ${datos.fuentes.join('; ')}`),
      h('p', { class: 'meta' }, datos.modelo ? `Valoración propuesta por IA (Google Gemini, modelo ${datos.modelo}) y comprobaciones automáticas.` : 'Sin IA: solo comprobaciones automáticas (control de cambios) y pasajes relacionados.'),
      resumen,
      h('p', { class: 'aviso' }, 'Los veredictos son una propuesta para apoyar a la Comisión de Titulación. La decisión es de la comisión: revise la evidencia y cambie el veredicto cuando corresponda.'),
      ...datos.avisos.map((a) => h('p', { class: 'aviso' }, a))),
    h('section', { class: 'bloque' },
      h('h3', {}, `Observaciones (${datos.observaciones.length})`),
      datos.observaciones.length ? null : h('p', {}, 'No hay observaciones seleccionadas.'),
      ...datos.observaciones.map((o, i) => tarjeta(o, i + 1))));
}
