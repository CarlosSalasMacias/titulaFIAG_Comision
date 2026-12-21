import JSZip from 'jszip';
import { atrib, descendientes, hijos, parsearXml } from '../lector/xml';
import type { Anotaciones, CambioRegistrado, Comentario } from './tipos';

/**
 * Lee los comentarios y el control de cambios de un .docx.
 * - Comentarios: word/comments.xml (+ commentsExtended.xml para las respuestas) y su anclaje en document.xml.
 * - Cambios: w:ins / w:del / w:moveTo / w:moveFrom agrupados por autor y párrafo.
 */

interface Segmento { texto: string; tipo: 'normal' | 'ins' | 'del'; autor: string | null; fecha: string | null }

const espacios = (s: string): string => s.replace(/\s+/g, ' ').trim();

function textoDe(el: Element): string {
  let t = '';
  const visitar = (n: Element): void => {
    for (const c of hijos(n)) {
      if (c.localName === 't' || c.localName === 'delText') t += c.textContent ?? '';
      else if (c.localName === 'tab') t += ' ';
      else if (c.localName === 'br' || c.localName === 'cr') t += ' ';
      else visitar(c);
    }
  };
  for (const p of descendientes(el, 'p')) { visitar(p); t += '\n'; }
  return t.split('\n').map(espacios).filter(Boolean).join(' ');
}

function leerComentariosXml(xml: string | null): { lista: Map<string, Omit<Comentario, 'textoAnclado' | 'parrafo' | 'padre'>>; paraIdAComentario: Map<string, string> } {
  const lista = new Map<string, Omit<Comentario, 'textoAnclado' | 'parrafo' | 'padre'>>();
  const paraIdAComentario = new Map<string, string>();
  if (!xml) return { lista, paraIdAComentario };
  for (const c of descendientes(parsearXml(xml).documentElement, 'comment')) {
    const id = atrib(c, 'id');
    if (id === null) continue;
    lista.set(id, { id, autor: atrib(c, 'author') ?? 'Sin autor', fecha: atrib(c, 'date'), texto: textoDe(c) });
    const ps = descendientes(c, 'p');
    const ultimo = ps[ps.length - 1];
    const paraId = ultimo?.getAttribute('w14:paraId');
    if (paraId) paraIdAComentario.set(paraId, id);
  }
  return { lista, paraIdAComentario };
}

function leerPadres(xml: string | null, paraIdAComentario: Map<string, string>): Map<string, string> {
  const padres = new Map<string, string>();
  if (!xml) return padres;
  for (const ce of descendientes(parsearXml(xml).documentElement, 'commentEx')) {
    const pid = ce.getAttribute('w15:paraId');
    const padre = ce.getAttribute('w15:paraIdParent');
    if (!pid || !padre) continue;
    const hijoId = paraIdAComentario.get(pid);
    const padreId = paraIdAComentario.get(padre);
    if (hijoId && padreId) padres.set(hijoId, padreId);
  }
  return padres;
}

export function analizarDocumentoXml(docXml: string): {
  parrafosAceptados: string[]; cambios: CambioRegistrado[]; cambiosFormato: number;
  anclas: Map<string, { texto: string; parrafo: string }>;
} {
  const raiz = parsearXml(docXml).documentElement;
  const cuerpo = descendientes(raiz, 'body')[0] ?? raiz;
  const parrafosAceptados: string[] = [];
  const cambios: CambioRegistrado[] = [];
  let cambiosFormato = 0;
  const rangosAbiertos = new Map<string, string>();
  const anclas = new Map<string, { texto: string; parrafo: string }>();
  let segmentos: Segmento[] = [];
  let referenciasEnParrafo: string[] = [];
  let rangosIniciadosEnParrafo: string[] = [];
  const parrafoDeRango = new Map<string, number>();
  const textosParrafo: string[] = [];
  let estado: { tipo: 'normal' | 'ins' | 'del'; autor: string | null; fecha: string | null } = { tipo: 'normal', autor: null, fecha: null };

  const agregar = (texto: string): void => {
    segmentos.push({ texto, tipo: estado.tipo, autor: estado.autor, fecha: estado.fecha });
    for (const k of rangosAbiertos.keys()) rangosAbiertos.set(k, rangosAbiertos.get(k)! + texto);
  };

  const cerrarParrafo = (): void => {
    const normal = (tipos: Segmento['tipo'][]): string => espacios(segmentos.filter((s) => tipos.includes(s.tipo)).map((s) => s.texto).join(''));
    const aceptado = normal(['normal', 'ins']);
    parrafosAceptados.push(aceptado);
    const original = espacios(segmentos.filter((s) => s.tipo !== 'ins').map((s) => s.texto).join(''));
    textosParrafo.push(original || aceptado);
    // cambios por autor
    const autores = new Set(segmentos.filter((s) => s.tipo !== 'normal').map((s) => s.autor ?? 'Sin autor'));
    for (const autor of autores) {
      const propio = (s: Segmento): boolean => (s.autor ?? 'Sin autor') === autor;
      // vista del autor: los cambios de otros autores se consideran aceptados
      const antes = espacios(segmentos.filter((s) => s.tipo === 'normal' || (s.tipo === 'del' && propio(s)) || (s.tipo === 'ins' && !propio(s))).map((s) => s.texto).join(''));
      const despues = espacios(segmentos.filter((s) => s.tipo === 'normal' || (s.tipo === 'ins' && propio(s))).map((s) => s.texto).join(''));
      const juntar = (tipo: 'ins' | 'del'): string[] => {
        const res: string[] = [];
        let actual = '';
        for (const s of segmentos) {
          if (s.tipo === tipo && propio(s)) actual += s.texto;
          else if (s.tipo === 'normal' && actual) { if (s.texto.trim()) { res.push(actual); actual = ''; } else actual += s.texto; }
        }
        if (actual) res.push(actual);
        return res.map(espacios).filter(Boolean);
      };
      const fecha = segmentos.find((s) => s.tipo !== 'normal' && propio(s))?.fecha ?? null;
      const eliminado = juntar('del');
      const insertado = juntar('ins');
      if (eliminado.length || insertado.length) cambios.push({ autor, fecha, antes, despues, eliminado, insertado });
    }
    const idxPar = textosParrafo.length - 1;
    for (const id of referenciasEnParrafo) {
      const a = anclas.get(id);
      if (a && !a.parrafo) a.parrafo = textosParrafo[parrafoDeRango.get(id) ?? idxPar] ?? '';
      if (!a) anclas.set(id, { texto: '', parrafo: textosParrafo[idxPar] });
    }
    for (const id of rangosIniciadosEnParrafo) parrafoDeRango.set(id, idxPar);
    segmentos = [];
    referenciasEnParrafo = [];
    rangosIniciadosEnParrafo = [];
  };

  const visitar = (n: Element): void => {
    for (const c of hijos(n)) {
      switch (c.localName) {
        case 'p': visitar(c); cerrarParrafo(); break;
        case 'ins': case 'moveTo': {
          const prev = estado;
          estado = { tipo: 'ins', autor: atrib(c, 'author'), fecha: atrib(c, 'date') };
          visitar(c);
          estado = prev;
          break;
        }
        case 'del': case 'moveFrom': {
          const prev = estado;
          estado = { tipo: 'del', autor: atrib(c, 'author'), fecha: atrib(c, 'date') };
          visitar(c);
          estado = prev;
          break;
        }
        case 'rPrChange': case 'pPrChange': case 'sectPrChange': case 'tblPrChange': cambiosFormato++; break;
        case 't': case 'delText': agregar(c.textContent ?? ''); break;
        case 'tab': agregar(' '); break;
        case 'br': case 'cr': agregar(' '); break;
        case 'instrText': case 'delInstrText': break;
        case 'commentRangeStart': { const id = atrib(c, 'id'); if (id !== null) { rangosAbiertos.set(id, ''); rangosIniciadosEnParrafo.push(id); } break; }
        case 'commentRangeEnd': {
          const id = atrib(c, 'id');
          if (id !== null && rangosAbiertos.has(id)) { anclas.set(id, { texto: espacios(rangosAbiertos.get(id)!), parrafo: '' }); rangosAbiertos.delete(id); }
          break;
        }
        case 'commentReference': { const id = atrib(c, 'id'); if (id !== null) referenciasEnParrafo.push(id); break; }
        default: visitar(c);
      }
    }
  };
  visitar(cuerpo);
  // rangos que empezaron pero su párrafo no se registró (raro)
  for (const [id, a] of anclas) if (!a.parrafo && parrafoDeRango.has(id)) a.parrafo = textosParrafo[parrafoDeRango.get(id)!] ?? '';
  return { parrafosAceptados, cambios, cambiosFormato, anclas };
}

export async function leerAnotaciones(datos: ArrayBuffer | Uint8Array): Promise<Anotaciones> {
  const zip = await JSZip.loadAsync(datos);
  const leer = async (ruta: string): Promise<string | null> => { const f = zip.file(ruta); return f ? f.async('string') : null; };
  const docXml = await leer('word/document.xml');
  if (!docXml) throw new Error('El archivo no parece un .docx válido (falta word/document.xml).');
  const { lista, paraIdAComentario } = leerComentariosXml(await leer('word/comments.xml'));
  const padres = leerPadres(await leer('word/commentsExtended.xml'), paraIdAComentario);
  const { parrafosAceptados, cambios, cambiosFormato, anclas } = analizarDocumentoXml(docXml);
  const comentarios: Comentario[] = [...lista.values()].map((c) => {
    const a = anclas.get(c.id);
    return { ...c, textoAnclado: a?.texto || a?.parrafo || '', parrafo: a?.parrafo ?? '', padre: padres.get(c.id) ?? null };
  });
  return { comentarios, cambios, cambiosFormato, parrafosAceptados };
}
