import { cobertura, mejorParrafo, similitud } from './texto';
import type { Evaluacion, Observacion } from './tipos';

/**
 * Evaluación sin IA.
 * - Cambios con control de cambios: se comprueba si el texto propuesto por el revisor está en el documento corregido.
 * - Comentarios: se busca el pasaje comentado; si sigue igual, se avisa (indicio de que no se modificó).
 * - Observaciones de un informe aparte: solo se muestra el pasaje más relacionado (sin veredicto).
 */
export function evaluarLocal(o: Observacion, parrafos: string[]): Evaluacion {
  const base = { id: o.id, cita: '', parrafos: [] as number[], citaVerificada: null, metodo: 'local' as const };

  if (o.origen === 'cambio' && o.cambio) {
    if (o.pendienteEnCorregido) {
      return { ...base, veredicto: 'no_atendida', justificacion: 'El cambio propuesto por el revisor sigue pendiente en el control de cambios del documento corregido: no se aceptó ni se rechazó.' };
    }
    const { antes, despues } = o.cambio;
    const conDespues = mejorParrafo(despues, parrafos);
    const conAntes = mejorParrafo(antes, parrafos);
    const sD = conDespues?.puntaje ?? 0;
    const sA = conAntes?.puntaje ?? 0;
    // el texto insertado/eliminado puede ser pequeño: se revisa también de forma literal en el mejor párrafo
    const parr = conDespues?.texto ?? '';
    const insertadoPresente = o.cambio.insertado.every((x) => parr.toLowerCase().includes(x.toLowerCase()));
    const eliminadoAusente = o.cambio.eliminado.every((x) => !parr.toLowerCase().includes(x.toLowerCase()) || despues.toLowerCase().includes(x.toLowerCase()));
    if (conDespues && sD >= 0.9 && insertadoPresente && eliminadoAusente) {
      return { ...base, veredicto: 'atendida', cita: conDespues.texto, parrafos: [conDespues.indice + 1], citaVerificada: true, justificacion: 'El párrafo del documento corregido coincide con el texto que propuso el revisor.' };
    }
    if (conAntes && sA >= 0.95 && sA > sD) {
      return { ...base, veredicto: 'no_atendida', cita: conAntes.texto, parrafos: [conAntes.indice + 1], citaVerificada: true, justificacion: 'El párrafo sigue igual que antes del cambio propuesto por el revisor.' };
    }
    if (conDespues && sD >= 0.6) {
      return { ...base, veredicto: 'parcial', cita: conDespues.texto, parrafos: [conDespues.indice + 1], citaVerificada: true, justificacion: 'El párrafo fue modificado, pero no coincide exactamente con lo propuesto por el revisor. Compare ambos textos.' };
    }
    return { ...base, veredicto: 'no_verificable', justificacion: 'No se encontró el párrafo en el documento corregido (pudo reescribirse o eliminarse).' };
  }

  if (o.origen === 'comentario' && o.contexto) {
    const m = mejorParrafo(o.contexto, parrafos, (a, b) => (cobertura(a, b) + similitud(a, b)) / 2);
    if (m && m.puntaje >= 0.5) {
      const idx = m.texto.toLowerCase().indexOf(o.contexto.toLowerCase().trim());
      const sinCambios = o.contexto.trim().length >= 15 && idx >= 0;
      return {
        ...base, veredicto: 'sin_evaluar', cita: m.texto, parrafos: [m.indice + 1], citaVerificada: true,
        justificacion: sinCambios
          ? 'Indicio: el texto comentado por el revisor sigue igual en el documento corregido. Verifique si la observación requería cambiarlo.'
          : 'El pasaje comentado aparece modificado en el documento corregido. Compare con la observación.',
      };
    }
    return { ...base, veredicto: 'sin_evaluar', justificacion: 'No se encontró el pasaje comentado en el documento corregido (pudo reescribirse o eliminarse).' };
  }

  const m = mejorParrafo(o.texto, parrafos, cobertura);
  if (m && m.puntaje >= 0.35) {
    return { ...base, veredicto: 'sin_evaluar', cita: m.texto, parrafos: [m.indice + 1], citaVerificada: true, justificacion: 'Pasaje del documento corregido más relacionado con la observación (búsqueda aproximada por palabras).' };
  }
  return { ...base, veredicto: 'sin_evaluar', justificacion: 'Sin IA no es posible valorar esta observación automáticamente.' };
}
