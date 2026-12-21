import { HOLGURA_PAGINAS_ESTIMADAS } from '../config';
import { contarPalabras, normalizar, clasificarMayusculas } from '../lector/texto';
import { principal, ubicacion, type Contexto } from './contexto';
import type { Hallazgo, Verificacion } from './tipos';
import { fmtNum, hallazgo, verificacion } from './util';
import { SINONIMOS } from '../perfiles';

// ---------------- Portada ----------------

export function reglasPortada(ctx: Contexto): Verificacion[] {
  const p = ctx.perfil;
  const norma = p.normas.portada;
  const res: Verificacion[] = [];
  const portada = normalizar(ctx.est.portadaTexto);

  const okLeyenda = p.portada.leyenda.some((l) => portada.includes(l));
  res.push(verificacion('portada.leyenda', 'Portada', `La portada indica "${p.portada.leyendaTexto}"`, norma, okLeyenda ? [] : [hallazgo('portada.leyenda', 'importante',
    `La portada no contiene la leyenda «${p.portada.leyendaTexto}», que identifica el tipo de documento.`, norma,
    `Use el formato de portada oficial (${norma}) y escriba la leyenda «${p.portada.leyendaTexto}» bajo el nombre de la carrera.`,
    { ubicacion: 'Portada' })]));

  const proy = /proyecto de investigacion/.test(portada);
  const art = /articulo academico[\s-]*cientifico/.test(portada);
  const decl = proy && !art ? 'proyecto' : art && !proy ? 'articulo' : null;
  const hsMod: Hallazgo[] = [];
  if (decl && decl !== p.modalidad) hsMod.push(hallazgo('portada.modalidad', 'importante',
    `La portada indica la modalidad "${decl === 'proyecto' ? 'Proyecto de Investigación' : 'Artículo Académico-científico'}", pero se está revisando como "${p.modalidad === 'proyecto' ? 'Proyecto de Investigación' : 'Artículo Académico-científico'}".`,
    norma, 'Verifique que la modalidad de la portada coincida con la de su trabajo (o cambie la modalidad en esta herramienta).', { ubicacion: 'Portada' }));
  else if (!decl) hsMod.push(hallazgo('portada.modalidad', 'sugerencia',
    'En la portada no se distingue una única modalidad (debe figurar solo "Proyecto de Investigación" o solo "Artículo Académico-científico").', norma,
    'Deje en la portada solo la modalidad que corresponde a su trabajo; elimine la otra opción de la plantilla.', { ubicacion: 'Portada' }));
  res.push(verificacion('portada.modalidad', 'Portada', 'La modalidad de la portada coincide con la revisada', norma, hsMod));

  // Título
  const titulo = ctx.tituloPortada;
  const nTit = 'portada.titulo';
  if (!titulo) {
    res.push(verificacion('portada.titulo_longitud', 'Portada', `Título de máximo ${p.portada.tituloMaxPalabras} palabras`, norma, [], { noEvaluable: true, detalle: 'No se pudo identificar el título en la portada (se busca bajo el rótulo "TEMA").' }));
    return res;
  }
  void nTit;
  const nPal = contarPalabras(titulo);
  res.push(verificacion('portada.titulo_longitud', 'Portada', `Título de máximo ${p.portada.tituloMaxPalabras} palabras`, norma, nPal > p.portada.tituloMaxPalabras ? [hallazgo('portada.titulo_longitud', 'importante',
    `El tema/título tiene ${nPal} palabras y no debe exceder ${p.portada.tituloMaxPalabras}.`, norma,
    'Reformule el título de modo que sea más conciso (elimine palabras redundantes, subtítulos o detalles que ya están en los objetivos).', { ubicacion: `Portada · «${titulo.slice(0, 60)}…»` })] : [], { detalle: `${nPal} palabras` }));

  const comillas = /["“”«»]/.test(titulo);
  res.push(verificacion('portada.titulo_comillas', 'Portada', 'Título sin comillas', norma, comillas ? [hallazgo('portada.titulo_comillas', 'importante',
    'El título lleva comillas; debe escribirse sin comillas.', norma, 'Elimine las comillas del título en la portada.', { ubicacion: `Portada · «${titulo.slice(0, 60)}»` })] : []));

  const todoMay = ctx.doc.parrafos.some((q) => q.idx < ctx.est.finPortada && q.texto.trim() && titulo.includes(q.texto.trim()) && q.runs.every((r) => r.mayusculas));
  const caso = clasificarMayusculas(titulo, todoMay);
  const hsC: Hallazgo[] = [];
  if (caso === 'mayusculas') hsC.push(hallazgo('portada.titulo_mayusculas', 'importante',
    'El título está en mayúsculas; solo la primera palabra y los nombres propios deben llevar mayúscula inicial.', norma,
    'Seleccione el título > Inicio > Cambiar mayúsculas y minúsculas > Tipo oración.', { ubicacion: `Portada · «${titulo.slice(0, 60)}»` }));
  else if (caso === 'titulo') hsC.push(hallazgo('portada.titulo_mayusculas', 'sugerencia',
    'El título parece tener mayúscula inicial en casi todas las palabras; solo la primera palabra y los nombres propios deben llevarla.', norma,
    'Revise el título y deje en minúscula las palabras que no sean nombres propios (Inicio > Cambiar mayúsculas y minúsculas > Tipo oración).', { ubicacion: `Portada · «${titulo.slice(0, 60)}»` }));
  res.push(verificacion('portada.titulo_mayusculas', 'Portada', 'Título con mayúscula solo en la primera palabra y nombres propios', norma, hsC));
  return res;
}

// ---------------- Estructura ----------------

export function reglasEstructura(ctx: Contexto): Verificacion[] {
  const p = ctx.perfil;
  const norma = p.normas.estructura;
  const res: Verificacion[] = [];
  const posiciones: { id: string; indice: number; pos: number }[] = [];

  p.secciones.forEach((def, indice) => {
    const enc = principal(ctx, def.id);
    const cond = (def.condicion === 'hayTablas' && !ctx.hayTablas) || (def.condicion === 'hayFiguras' && !ctx.hayFiguras);
    const titulo = `Sección «${def.nombre}»`;
    const normaSec = def.norma ?? norma;
    if (enc) { posiciones.push({ id: def.id, indice, pos: enc.titulo.parrafo.idx }); res.push(verificacion(`estructura.${def.id}`, 'Estructura', titulo, normaSec, [])); return; }
    if (def.id === 'indice' && ctx.doc.tieneTOC) { res.push(verificacion(`estructura.${def.id}`, 'Estructura', titulo, normaSec, [], { detalle: 'Se detectó una tabla de contenido automática.' })); return; }
    if (cond) { res.push(verificacion(`estructura.${def.id}`, 'Estructura', titulo, normaSec, [], { noEvaluable: true, detalle: 'No aplica: el documento no tiene ' + (def.condicion === 'hayTablas' ? 'tablas.' : 'figuras.') })); return; }
    const sin = (SINONIMOS[def.id] ?? []).slice(0, 4).join(', ');
    const sev = def.severidadFalta ?? (def.obligatoria ? 'critico' : 'sugerencia');
    res.push(verificacion(`estructura.${def.id}`, 'Estructura', titulo, normaSec, [hallazgo(`estructura.${def.id}`, sev,
      `No se encontró la sección «${def.nombre}».`, normaSec,
      `Agregue un título «${def.nombre}» con el contenido que indica el instructivo. Si ya existe con otro nombre, renómbrelo (títulos aceptados: ${sin}). Verifique que el título tenga un estilo de título (Título 1) o esté en negrita.`)]));
  });

  // orden
  const inv: string[] = [];
  const porPos = [...posiciones].sort((a, b) => a.pos - b.pos);
  let maxIdx = -1;
  for (const s of porPos) {
    if (s.indice < maxIdx) inv.push(p.secciones[s.indice].nombre);
    else maxIdx = s.indice;
  }
  res.push(verificacion('estructura.orden', 'Estructura', 'Las secciones siguen el orden del instructivo', norma, inv.length ? [hallazgo('estructura.orden', 'importante',
    `Las siguientes secciones aparecen fuera del orden establecido: ${inv.join(', ')}. Orden esperado: ${p.secciones.filter((s) => s.obligatoria).map((s) => s.nombre.replace(/ \(.*\)/, '')).join(' → ')}.`,
    norma, 'Mueva las secciones indicadas a su lugar (en la Vista Esquema o el Panel de navegación puede arrastrar los títulos).')] : []));
  return res;
}

// ---------------- Extensión ----------------

export function reglasExtension(ctx: Contexto): Verificacion[] {
  const p = ctx.perfil;
  const norma = p.normas.extension ?? p.normas.estructura;
  const res: Verificacion[] = [];
  const hol = HOLGURA_PAGINAS_ESTIMADAS;

  for (const def of p.secciones) {
    if (!def.paginas) continue;
    const enc = principal(ctx, def.id);
    const id = `extension.${def.id}`;
    const rango = [def.paginas.min !== undefined ? `mínimo ${fmtNum(def.paginas.min)}` : '', def.paginas.max !== undefined ? `máximo ${fmtNum(def.paginas.max)}` : ''].filter(Boolean).join(', ');
    const titulo = `Extensión de «${def.nombre}» (${rango} pág., estimado)`;
    if (!enc) { res.push(verificacion(id, 'Extensión', titulo, def.norma ?? norma, [], { noEvaluable: true, detalle: 'La sección no se encontró.' })); continue; }
    const chars = enc.contenido.filter((q) => !q.enTabla).reduce((a, q) => a + q.texto.trim().length, 0);
    const pags = chars / ctx.cpp;
    const bajo = def.paginas.min !== undefined && pags < def.paginas.min * (1 - hol);
    const alto = def.paginas.max !== undefined && pags > def.paginas.max * (1 + hol);
    const hs: Hallazgo[] = [];
    if (bajo || alto) hs.push(hallazgo(id, 'sugerencia',
      `La sección «${def.nombre}» tiene aproximadamente ${fmtNum(pags)} páginas (estimado a partir de ${chars.toLocaleString('es-EC')} caracteres) y se espera ${rango} página(s).`,
      def.norma ?? norma,
      bajo ? 'Desarrolle más la sección con argumentos y citas de respaldo.' : 'Sintetice la sección: elimine redundancias o traslade el detalle a otra sección o a anexos.',
      { ubicacion: ubicacion(ctx, enc.titulo.parrafo), estimado: true }));
    res.push(verificacion(id, 'Extensión', titulo, def.norma ?? norma, hs, { detalle: `≈ ${fmtNum(pags)} páginas (estimado)` }));
  }

  const tp = p.extension?.totalPaginas;
  if (tp) {
    const norma2 = p.normas.extension ?? norma;
    let paginas: number; let fuente: string; let estimado: boolean;
    if (ctx.doc.paginasApp) {
      paginas = ctx.doc.paginasApp - (p.extension?.sinPortada ? 1 : 0);
      fuente = 'conteo de páginas guardado por Word en el archivo (docProps/app.xml), restando la portada';
      estimado = false;
    } else {
      const chars = ctx.doc.parrafos.filter((q) => !q.enTabla && q.idx >= ctx.est.finPortada).reduce((a, q) => a + q.texto.trim().length, 0);
      paginas = chars / ctx.cpp;
      fuente = 'estimación por número de caracteres (el archivo no trae conteo de páginas)';
      estimado = true;
    }
    const bajo = paginas < tp.min * (estimado ? 1 - hol : 1);
    const alto = paginas > tp.max * (estimado ? 1 + hol : 1) + (estimado ? 0 : 0.0001);
    const hs: Hallazgo[] = [];
    if (bajo || alto) hs.push(hallazgo('extension.total', estimado ? 'sugerencia' : 'importante',
      `El documento (sin portada) tiene ${estimado ? 'aproximadamente ' : ''}${fmtNum(paginas)} páginas [${fuente}] y debe tener entre ${tp.min} y ${tp.max}.`, norma2,
      bajo ? 'Amplíe las secciones que lo requieran hasta alcanzar la extensión mínima.' : 'Reduzca la extensión: sintetice texto o elimine contenido que no sea esencial. Verifique el conteo en Word (Revisar > Contar palabras).',
      { estimado, ubicacion: 'Documento completo' }));
    res.push(verificacion('extension.total', 'Extensión', `Extensión total de ${tp.min} a ${tp.max} páginas (sin portada)`, norma2, hs, { detalle: `${estimado ? '≈ ' : ''}${fmtNum(paginas)} páginas — ${fuente}` }));
  }
  return res;
}
