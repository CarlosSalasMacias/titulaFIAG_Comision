import { CARACTERES_POR_PAGINA, MIN_PALABRAS_PARRAFO_CUERPO } from '../config';
import { coincideSinonimo, contenidoDe, RE_CAPTION, esTOC, segmentar, type Estructura, type Titulo } from '../lector/segmentar';
import { contarPalabras, normalizar, primerasPalabras } from '../lector/texto';
import type { Documento, Parrafo } from '../lector/tipos';
import { sinonimosNorm, todosLosSinonimos, type Perfil, type SeccionPerfil } from '../perfiles';

export interface SeccionEncontrada {
  def: SeccionPerfil;
  titulo: Titulo;
  contenido: Parrafo[];
}

export interface OpcionesRevision {
  /** Año actual (inyectable para pruebas reproducibles) */
  anioActual?: number;
  /** Anteproyecto aprobado (opcional) para comparar tema y objetivos del informe final */
  anteproyecto?: Documento | null;
}

export interface Contexto {
  doc: Documento;
  est: Estructura;
  perfil: Perfil;
  anioActual: number;
  cpp: number;
  /** secciones del perfil encontradas (todas las coincidencias, la primera es la principal) */
  encontradas: Map<string, SeccionEncontrada[]>;
  /** títulos considerados "principales" (nivel 1 o coincidencia con una sección del perfil) */
  principales: Set<Titulo>;
  /** rango [inicio, fin) de párrafos del cuerpo (para formato) */
  inicioCuerpo: number;
  finCuerpo: number;
  refs: { titulo: Titulo; entradas: Parrafo[] } | null;
  idxTitulos: Set<number>;
  tituloPortada: string | null;
  hayTablas: boolean;
  hayFiguras: boolean;
  anteproyecto: Documento | null;
}

export function principal(ctx: Contexto, id: string): SeccionEncontrada | null {
  return ctx.encontradas.get(id)?.[0] ?? null;
}

export function seccionDeParrafo(ctx: Contexto, idx: number): string {
  let nombre = '';
  for (const t of ctx.est.titulos) {
    if (t.parrafo.idx > idx) break;
    if (ctx.principales.has(t) && !t.esEtiquetaCapitulo) nombre = t.limpio;
  }
  return nombre;
}

export function ubicacion(ctx: Contexto, p: Parrafo): string {
  const sec = p.idx < ctx.est.finPortada ? 'Portada' : seccionDeParrafo(ctx, p.idx);
  const frag = primerasPalabras(p.texto, 8);
  return (sec ? sec + ' · ' : '') + (frag ? `«${frag}»` : '(párrafo vacío)');
}

function extraerTituloPortada(doc: Documento, fin: number): string | null {
  const ps = doc.parrafos.filter((p) => p.idx < fin && !p.enTabla && p.texto.trim());
  const reFin = /^(linea|sub ?linea|estudiante|autor|tutor|cotutor|carrera|facultad)/;
  for (let i = 0; i < ps.length; i++) {
    const n = normalizar(ps[i].texto);
    const m = /^tema\s*:\s*(.+)/.exec(ps[i].texto.trim().replace(/^TEMA/i, 'tema'));
    if (m && m[1].trim()) return m[1].trim();
    if (/^tema[:\s]*$/.test(n)) {
      const partes: string[] = [];
      for (let j = i + 1; j < ps.length; j++) {
        if (reFin.test(normalizar(ps[j].texto))) break;
        partes.push(ps[j].texto.trim());
        if (partes.length >= 4) break;
      }
      if (partes.length) return partes.join(' ');
    }
  }
  // Respaldo: párrafo de mayor tamaño con varias palabras que no sea un rótulo institucional
  let mejor: Parrafo | null = null; let mejorTam = 0;
  for (const p of ps) {
    const n = normalizar(p.texto);
    if (/universidad|facultad|carrera|anteproyecto|trabajo de titulacion|modalidad|periodo|presentado|proyecto de investigacion|articulo academico|manabi|ecuador/.test(n)) continue;
    if (contarPalabras(p.texto) < 4) continue;
    const tam = Math.max(0, ...p.runs.map((r) => r.tamanoPt ?? 0));
    if (tam > mejorTam) { mejorTam = tam; mejor = p; }
  }
  return mejor ? mejor.texto.trim() : null;
}

export function construirContexto(doc: Documento, perfil: Perfil, opciones: OpcionesRevision = {}): Contexto {
  const est = segmentar(doc, todosLosSinonimos());
  const cpp = perfil.extension?.caracteresPorPagina ?? CARACTERES_POR_PAGINA;
  const encontradas = new Map<string, SeccionEncontrada[]>();
  const usados = new Set<Titulo>();
  const candidatos = est.titulos.filter((t) => !t.esEtiquetaCapitulo && t.parrafo.idx >= est.finPortada);

  const buscar = (def: SeccionPerfil, soloNivel1: boolean): void => {
    const sin = sinonimosNorm(def.id);
    for (const t of candidatos) {
      if (usados.has(t) || (soloNivel1 && t.nivel > 1)) continue;
      if (coincideSinonimo(normalizar(t.limpio), sin)) {
        const lista = encontradas.get(def.id) ?? [];
        // «Objetivos» seguido de «Objetivo general»: el segundo es un rótulo dentro de la misma sección, no otra sección
        const anterior = candidatos[candidatos.indexOf(t) - 1];
        if (anterior && lista.some((x) => x.titulo === anterior)) continue;
        lista.push({ def, titulo: t, contenido: contenidoDe(doc, est, t) });
        encontradas.set(def.id, lista);
        usados.add(t);
      }
    }
  };
  for (const def of perfil.secciones) buscar(def, true);
  for (const def of perfil.secciones) if (!encontradas.has(def.id)) buscar(def, false);

  // El contenido de una sección llega hasta el siguiente título de sección, no hasta el
  // siguiente título del mismo nivel: en documentos reales «Marco teórico» suele ir en
  // negrita simple y sus subtítulos numerados (2.1, 2.1.1) con estilos de título, que la
  // detección asigna al mismo nivel o a uno menor.
  const todos = todosLosSinonimos();
  const esFinDeSeccion = (x: Titulo): boolean => x.esEtiquetaCapitulo || usados.has(x)
    || ((x.profundidad === null || x.profundidad <= 1) && coincideSinonimo(normalizar(x.limpio), todos));
  for (const lista of encontradas.values()) {
    for (const sec of lista) {
      const i = est.titulos.indexOf(sec.titulo);
      const propios = sinonimosNorm(sec.def.id);
      let fin = doc.parrafos.length;
      for (let j = i + 1; j < est.titulos.length; j++) {
        const x = est.titulos[j];
        // «Objetivo general» dentro de «Objetivos» es parte de la misma sección
        if (!usados.has(x) && coincideSinonimo(normalizar(x.limpio), propios)) continue;
        if (esFinDeSeccion(x)) { fin = x.parrafo.idx; break; }
      }
      sec.contenido = doc.parrafos.slice(sec.titulo.parrafo.idx + 1, fin);
    }
  }

  const principales = new Set<Titulo>();
  // Un párrafo solo en negrita y centrado («Tutor», el rol bajo una firma) no es título principal salvo que sea una sección conocida
  for (const t of candidatos) if ((t.nivel <= 1 && t.origen !== 'negrita') || usados.has(t)) principales.add(t);
  for (const t of est.titulos) if (t.esEtiquetaCapitulo && t.parrafo.idx >= est.finPortada) principales.add(t);

  // Referencias
  let refs: Contexto['refs'] = null;
  const secRef = encontradas.get('referencias')?.[0];
  if (secRef) {
    const entradas = secRef.contenido.filter((p) => !p.enTabla && p.texto.trim() && !est.titulos.some((t) => t.parrafo === p));
    refs = { titulo: secRef.titulo, entradas };
  }

  // Región del cuerpo para pruebas de formato
  let inicioCuerpo = est.finPortada;
  if (perfil.tipo === 'informe_final') {
    const intro = encontradas.get('introduccion')?.[0];
    if (intro) inicioCuerpo = intro.titulo.parrafo.idx;
  }
  let finCuerpo = doc.parrafos.length;
  if (secRef && secRef.titulo.parrafo.idx > inicioCuerpo) finCuerpo = secRef.titulo.parrafo.idx;
  else {
    const anex = encontradas.get('anexos')?.[0];
    if (anex && anex.titulo.parrafo.idx > inicioCuerpo) finCuerpo = anex.titulo.parrafo.idx;
  }

  const idxTitulos = new Set(est.titulos.map((t) => t.parrafo.idx));
  const hayTablas = doc.elementos.some((e) => e.tipo === 'tbl' && e.t.posElemento >= (doc.parrafos[inicioCuerpo]?.posElemento ?? 0)
    && e.t.posElemento <= (doc.parrafos[Math.min(finCuerpo, doc.parrafos.length - 1)]?.posElemento ?? Infinity));
  const hayFiguras = doc.parrafos.some((p) => p.tieneImagen && !p.enTabla && p.idx >= inicioCuerpo && p.idx < finCuerpo);

  return {
    doc, est, perfil, anioActual: opciones.anioActual ?? new Date().getFullYear(), cpp, encontradas, principales,
    inicioCuerpo, finCuerpo, refs, idxTitulos, tituloPortada: extraerTituloPortada(doc, est.finPortada), hayTablas, hayFiguras,
    anteproyecto: opciones.anteproyecto ?? null,
  };
}

/** Párrafos de prosa del cuerpo (se excluyen títulos, pies de tabla/figura, tablas, listas, índices y líneas cortas). */
export function parrafosCuerpo(ctx: Contexto): Parrafo[] {
  return ctx.doc.parrafos.filter((p) =>
    p.idx >= ctx.inicioCuerpo && p.idx < ctx.finCuerpo && !p.enTabla && !ctx.idxTitulos.has(p.idx)
    && !p.numerado && !RE_CAPTION.test(p.texto.trim()) && !esTOC(p)
    && contarPalabras(p.texto) >= MIN_PALABRAS_PARRAFO_CUERPO);
}
