import { h } from '../ui/dom';
import type { ResultadoRevision } from '../reglas';
import type { Hallazgo, Severidad, Verificacion } from '../reglas/tipos';

const ETIQUETA: Record<Severidad, string> = { critico: 'Crítico', importante: 'Importante', sugerencia: 'Sugerencia' };
const SIMBOLO: Record<Severidad, string> = { critico: '✖', importante: '▲', sugerencia: '●' };
const SEMAFORO = {
  rojo: { titulo: 'Rojo: hay incumplimientos críticos', texto: 'Corrija primero los hallazgos críticos antes de entregar el documento.' },
  amarillo: { titulo: 'Amarillo: hay aspectos importantes por corregir', texto: 'No se detectaron incumplimientos críticos, pero hay aspectos importantes por revisar.' },
  verde: { titulo: 'Verde: no se detectaron incumplimientos', texto: 'Con las reglas automáticas revisadas no se encontraron observaciones importantes. Esto no reemplaza la revisión de la Comisión de Titulación.' },
} as const;

function tarjetaHallazgo(hz: Hallazgo): HTMLElement {
  return h('article', { class: `hallazgo sev-${hz.severidad}` },
    h('p', { class: 'hallazgo-titulo' },
      h('span', { class: `etiqueta sev-${hz.severidad}` }, `${SIMBOLO[hz.severidad]} ${ETIQUETA[hz.severidad]}`),
      hz.estimado ? h('span', { class: 'etiqueta estimado' }, 'Estimado') : null,
      ' ', hz.mensaje),
    h('dl', { class: 'detalle' },
      hz.ubicacion ? h('div', {}, h('dt', {}, 'Ubicación'), h('dd', {}, hz.ubicacion)) : null,
      hz.ejemplos && hz.ejemplos.length ? h('div', {}, h('dt', {}, 'Otros ejemplos'), h('dd', {}, h('ul', {}, ...hz.ejemplos.map((e) => h('li', {}, e))))) : null,
      h('div', {}, h('dt', {}, 'Norma'), h('dd', {}, hz.norma)),
      h('div', {}, h('dt', {}, 'Cómo corregir'), h('dd', {}, hz.comoCorregir))));
}

function filaVerificacion(v: Verificacion): HTMLElement {
  const estado = v.noEvaluable ? 'noeval' : v.ok ? 'ok' : 'falla';
  const simbolo = { noeval: 'ⓘ', ok: '✔', falla: '✖' }[estado];
  const texto = { noeval: 'No evaluable', ok: 'Cumple', falla: 'No cumple' }[estado];
  return h('li', { class: `verif verif-${estado}` },
    h('span', { class: 'verif-estado' }, `${simbolo} ${texto}`),
    h('span', { class: 'verif-titulo' }, v.titulo),
    v.detalle ? h('span', { class: 'verif-detalle' }, v.detalle) : null);
}

const CATEGORIAS = ['Portada', 'Formato', 'Estructura', 'Extensión', 'Referencias', 'Contenido'] as const;

export function renderInforme(r: ResultadoRevision, nombreArchivo: string, fecha = new Date()): HTMLElement {
  const sem = SEMAFORO[r.semaforo];
  const total = r.hallazgos.length;
  const cab = h('header', { class: 'informe-cab' },
    h('h2', {}, 'Informe de revisión'),
    h('p', { class: 'meta' }, `Archivo: ${nombreArchivo} · Perfil aplicado: ${r.perfil.nombre} · Fecha: ${fecha.toLocaleDateString('es-EC')} · Año de referencia para antigüedad de fuentes: ${r.anioActual}`),
    r.tituloDetectado ? h('p', { class: 'meta' }, `Título detectado en la portada: «${r.tituloDetectado}»`) : null,
    h('div', { class: `semaforo sem-${r.semaforo}`, role: 'status' },
      h('span', { class: 'luz', 'aria-hidden': 'true' }),
      h('div', {}, h('strong', {}, sem.titulo), h('p', {}, sem.texto))),
    h('ul', { class: 'conteo' },
      h('li', { class: 'sev-critico' }, `${SIMBOLO.critico} Críticos: ${r.conteo.critico}`),
      h('li', { class: 'sev-importante' }, `${SIMBOLO.importante} Importantes: ${r.conteo.importante}`),
      h('li', { class: 'sev-sugerencia' }, `${SIMBOLO.sugerencia} Sugerencias: ${r.conteo.sugerencia}`)),
    r.perfil.nota ? h('p', { class: 'aviso' }, r.perfil.nota) : null,
    ...r.advertencias.map((a) => h('p', { class: 'aviso' }, a)));

  const seccionHallazgos = h('section', { class: 'bloque' },
    h('h3', {}, `Qué corregir (${total})`),
    total === 0 ? h('p', {}, 'No hay hallazgos para este perfil de reglas.') : null,
    ...r.hallazgos.map(tarjetaHallazgo));

  const cumplimiento = h('section', { class: 'bloque' },
    h('h3', {}, 'Detalle de todas las verificaciones'),
    ...CATEGORIAS.map((cat) => {
      const vs = r.verificaciones.filter((v) => v.categoria === cat);
      if (!vs.length) return null;
      return h('details', { class: 'categoria', open: true },
        h('summary', {}, `${cat} (${vs.filter((v) => v.ok).length}/${vs.filter((v) => !v.noEvaluable).length} cumplen)`),
        h('ul', {}, ...vs.map(filaVerificacion)));
    }));

  const pie = h('footer', { class: 'informe-pie' },
    h('p', {}, 'Esta revisión es orientativa y automática: aplica reglas del Instructivo de Titulación de la FIAG (abril 2026) y del Reglamento de Titulación de la UTM. No reemplaza la revisión de la Comisión de Titulación ni del tutor. Los conteos de páginas y de caracteres pueden ser estimados; el documento nunca salió de su navegador.'));

  return h('section', { class: 'informe', id: 'informe' }, cab, seccionHallazgos, cumplimiento, pie);
}
