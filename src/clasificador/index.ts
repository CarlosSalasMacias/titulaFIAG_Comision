import type { Documento } from '../lector/tipos';
import { coincideSinonimo, segmentar, type Estructura } from '../lector/segmentar';
import { normalizar } from '../lector/texto';
import { sinonimosNorm, todosLosSinonimos } from '../perfiles';

export type TipoDoc = 'anteproyecto' | 'informe_final';
export type Modalidad = 'proyecto' | 'articulo';
export type Confianza = 'alta' | 'media' | 'baja';

export interface Clasificacion {
  tipo: TipoDoc | null;
  modalidad: Modalidad | null;
  confianzaTipo: Confianza;
  confianzaModalidad: Confianza;
  evidencias: string[];
}

/** Detecta tipo de documento y modalidad a partir de la portada; usa la estructura como respaldo. */
export function clasificar(doc: Documento, est?: Estructura): Clasificacion {
  const estructura = est ?? segmentar(doc, todosLosSinonimos());
  const portada = normalizar(estructura.portadaTexto);
  const evidencias: string[] = [];
  let tipo: TipoDoc | null = null;
  let confianzaTipo: Confianza = 'baja';

  const conAnte = portada.includes('anteproyecto de trabajo de titulacion');
  const conAnteSuelto = portada.includes('anteproyecto');
  const conInformeAlta = portada.includes('presentado como requisito para la obtencion del titulo');
  const conTrabajo = portada.includes('trabajo de titulacion');

  if (conAnte) { tipo = 'anteproyecto'; confianzaTipo = 'alta'; evidencias.push('La portada dice "Anteproyecto de Trabajo de titulación".'); }
  else if (conInformeAlta) { tipo = 'informe_final'; confianzaTipo = 'alta'; evidencias.push('La portada dice "Presentado como requisito para la obtención del título".'); }
  else if (conAnteSuelto) { tipo = 'anteproyecto'; confianzaTipo = 'media'; evidencias.push('La portada menciona "anteproyecto".'); }
  else if (conTrabajo) { tipo = 'informe_final'; confianzaTipo = 'media'; evidencias.push('La portada dice "Trabajo de titulación" (sin "anteproyecto").'); }

  // Respaldo por estructura
  const tieneSec = (id: string): boolean =>
    estructura.titulos.some((t) => !t.esEtiquetaCapitulo && coincideSinonimo(normalizar(t.limpio), sinonimosNorm(id)));
  const cron = tieneSec('cronograma');
  const resEsp = tieneSec('resultados_esperados');
  const resumen = tieneSec('resumen');
  const abs = tieneSec('abstract');
  const concl = tieneSec('conclusiones');
  const apunteAnte = cron || resEsp;
  const apunteInf = resumen || abs || concl;
  if (tipo === null) {
    if (apunteAnte && !apunteInf) { tipo = 'anteproyecto'; confianzaTipo = 'baja'; evidencias.push('La portada no es concluyente; la estructura (cronograma / resultados esperados) sugiere anteproyecto.'); }
    else if (apunteInf && !apunteAnte) { tipo = 'informe_final'; confianzaTipo = 'baja'; evidencias.push('La portada no es concluyente; la estructura (resumen / abstract / conclusiones) sugiere informe final.'); }
    else evidencias.push('No se pudo determinar el tipo de documento por la portada ni por la estructura.');
  } else if (confianzaTipo === 'media') {
    if ((tipo === 'anteproyecto' && apunteInf && !apunteAnte) || (tipo === 'informe_final' && apunteAnte && !apunteInf)) {
      evidencias.push('Aviso: la estructura del documento sugiere el otro tipo; verifique la selección.');
      confianzaTipo = 'baja';
    }
  }

  // Modalidad
  let modalidad: Modalidad | null = null;
  let confianzaModalidad: Confianza = 'baja';
  const proy = /proyecto de investigacion/.test(portada);
  const art = /articulo academico[\s-]*cientifico/.test(portada);
  if (proy && !art) { modalidad = 'proyecto'; confianzaModalidad = 'alta'; evidencias.push('La portada indica la modalidad "Proyecto de Investigación".'); }
  else if (art && !proy) { modalidad = 'articulo'; confianzaModalidad = 'alta'; evidencias.push('La portada indica la modalidad "Artículo Académico-científico".'); }
  else if (proy && art) {
    evidencias.push('La portada menciona ambas modalidades (parece la plantilla sin editar); elija la que corresponde.');
  }
  if (modalidad === null) {
    if (tipo === 'anteproyecto') {
      const conProblema = tieneSec('formulacion_problema') || tieneSec('justificacion') || tieneSec('marco_teorico');
      if (conProblema) { modalidad = 'proyecto'; confianzaModalidad = 'baja'; evidencias.push('Por la estructura (formulación del problema / justificación / marco teórico) parece Proyecto de Investigación.'); }
      else if (resEsp || cron) { modalidad = 'articulo'; confianzaModalidad = 'baja'; evidencias.push('Por la estructura (sin formulación, justificación ni marco teórico) parece Artículo Académico-científico.'); }
    } else if (tipo === 'informe_final') {
      if (tieneSec('constancia_aceptacion')) { modalidad = 'articulo'; confianzaModalidad = 'baja'; evidencias.push('Hay una constancia de aceptación de artículo: parece Artículo Académico-científico.'); }
      else if (tieneSec('marco_teorico') || tieneSec('metodologia') || concl) { modalidad = 'proyecto'; confianzaModalidad = 'baja'; evidencias.push('Por la estructura parece Proyecto de Investigación.'); }
    }
  }
  return { tipo, modalidad, confianzaTipo, confianzaModalidad, evidencias };
}
