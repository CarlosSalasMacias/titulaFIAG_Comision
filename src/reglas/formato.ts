import { MAX_EJEMPLOS, TOLERANCIA_ESPACIADO_PT, TOLERANCIA_INTERLINEADO } from '../config';
import { coincideSinonimo, esTOC, RE_CAPTION, type Titulo } from '../lector/segmentar';
import { clasificarMayusculas, contarPalabras, normalizar } from '../lector/texto';
import { todosLosSinonimos } from '../perfiles';
import type { Parrafo } from '../lector/tipos';
import { ubicacion, parrafosCuerpo, type Contexto } from './contexto';
import type { Hallazgo, Verificacion } from './tipos';
import {
  conMargen, evaluarPct, fmtNum, hallazgo, hallazgoPct, proporcionRuns, resumenObservado, verificacion,
} from './util';

const CAT = 'Formato' as const;

function seccionesEvaluables(ctx: Contexto): { idx: number; sec: Contexto['doc']['secciones'][number] }[] {
  const { secciones } = ctx.doc;
  return secciones
    .map((sec, idx) => ({ idx, sec }))
    .filter(({ idx, sec }) => !(secciones.length > 1 && idx === 0 && sec.ultimoParrafo < ctx.est.finPortada));
}

function formatoHoja(ctx: Contexto): Verificacion {
  const f = ctx.perfil.formato!;
  const norma = ctx.perfil.normas.formato;
  const titulo = 'Hoja tamaño A4';
  const ev = seccionesEvaluables(ctx);
  if (!ev.length) return verificacion('formato.hoja', CAT, titulo, norma, [], { noEvaluable: true, detalle: 'No se encontró la configuración de página.' });
  const malas = ev.filter(({ sec }) => {
    if (sec.anchoCm === null || sec.altoCm === null) return true;
    const [a, b] = [sec.anchoCm, sec.altoCm];
    const ok1 = conMargen(a, 21.0, 0.1) && conMargen(b, 29.7, 0.1);
    const ok2 = conMargen(a, 29.7, 0.1) && conMargen(b, 21.0, 0.1);
    return !(ok1 || ok2);
  });
  const hs: Hallazgo[] = malas.length ? [hallazgo('formato.hoja', 'critico',
    'La hoja no es A4 (21,0 × 29,7 cm): ' + malas.map(({ idx, sec }) =>
      `sección ${idx + 1} = ${sec.anchoCm === null ? 'sin tamaño definido' : `${fmtNum(sec.anchoCm)} × ${fmtNum(sec.altoCm ?? 0)} cm`}`).join('; ') + '.',
    norma, 'En Word: pestaña Diseño > Tamaño > A4. Si el documento tiene varias secciones, repita en cada una o seleccione todo el documento antes de cambiarlo.',
    { ubicacion: 'Configuración de página (Diseño > Tamaño)' })] : [];
  void f;
  return verificacion('formato.hoja', CAT, titulo, norma, hs);
}

function formatoMargenes(ctx: Contexto): Verificacion {
  const f = ctx.perfil.formato!;
  const m = f.margenesCm;
  const norma = ctx.perfil.normas.formato;
  const titulo = `Márgenes (sup. ${fmtNum(m.sup)} / inf. ${fmtNum(m.inf)} / izq. ${fmtNum(m.izq)} / der. ${fmtNum(m.der)} cm)`;
  const ev = seccionesEvaluables(ctx);
  if (!ev.length) return verificacion('formato.margenes', CAT, titulo, norma, [], { noEvaluable: true });
  const problemas: string[] = [];
  const lados: [keyof typeof m, string][] = [['sup', 'superior'], ['inf', 'inferior'], ['izq', 'izquierdo'], ['der', 'derecho']];
  for (const { idx, sec } of ev) {
    for (const [k, nombre] of lados) {
      const v = sec.margenes[k];
      if (v === null || !conMargen(v, m[k], f.toleranciaCm)) {
        problemas.push(`sección ${idx + 1}: margen ${nombre} ${v === null ? 'sin definir' : fmtNum(v, 2) + ' cm'} (debe ser ${fmtNum(m[k])} cm)`);
      }
    }
  }
  const hs = problemas.length ? [hallazgo('formato.margenes', 'critico',
    `Los márgenes no cumplen lo exigido (tolerancia ±${fmtNum(f.toleranciaCm)} cm): ${problemas.slice(0, 6).join('; ')}${problemas.length > 6 ? '…' : ''}.`,
    norma,
    `En Word: Diseño > Márgenes > Márgenes personalizados. Escriba superior ${fmtNum(m.sup)}, inferior ${fmtNum(m.inf)}, izquierdo ${fmtNum(m.izq)} y derecho ${fmtNum(m.der)} cm, y en "Aplicar a" elija "Todo el documento".`,
    { ubicacion: 'Configuración de página (Diseño > Márgenes)' })] : [];
  return verificacion('formato.margenes', CAT, titulo, norma, hs);
}

function textoPlanoFuente(p: Parrafo): string {
  const c = new Map<string, number>();
  for (const r of p.runs) { const k = r.fuente ?? '(sin definir)'; c.set(k, (c.get(k) ?? 0) + r.texto.length); }
  return [...c.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '(sin definir)';
}

function formatoCuerpo(ctx: Contexto): Verificacion[] {
  const f = ctx.perfil.formato!;
  const norma = ctx.perfil.normas.formato;
  const u = f.umbralCumplimiento;
  const ps = parrafosCuerpo(ctx);
  const nombre = f.fuente;
  const sinCuerpo = ps.length === 0;
  const res: Verificacion[] = [];
  const noEval = (id: string, t: string): Verificacion => verificacion(id, CAT, t, norma, [], { noEvaluable: true, detalle: 'No se identificaron párrafos de texto del cuerpo para evaluar.' });
  const titulos = {
    fuente: `Tipo de letra del cuerpo: ${nombre}`,
    tamano: `Tamaño de letra del cuerpo: ${f.tamanoPt} pt`,
    interlineado: `Interlineado del cuerpo: ${fmtNum(f.interlineado)}`,
    justificado: 'Texto justificado',
    espaciado: `Espaciado entre párrafos: ${f.espaciadoPt} pt`,
    sangria: `Sangría de primera línea: ${f.sangriaPrimeraLineaCm !== null ? fmtNum(f.sangriaPrimeraLineaCm) : ''} cm`,
  };
  if (sinCuerpo) {
    const ids: [string, string][] = [['formato.fuente', titulos.fuente], ['formato.tamano', titulos.tamano], ['formato.interlineado', titulos.interlineado], ['formato.justificado', titulos.justificado], ['formato.espaciado', titulos.espaciado]];
    if (f.sangriaPrimeraLineaCm !== null) ids.push(['formato.sangria', titulos.sangria]);
    return ids.map(([i, t]) => noEval(i, t));
  }

  const rFuente = evaluarPct(ps, (p) => proporcionRuns(p, (r) => (r.fuente ?? '').toLowerCase() === nombre.toLowerCase()) >= 0.9);
  res.push(verificacion('formato.fuente', CAT, titulos.fuente, norma, hallazgoPct(ctx, 'formato.fuente', 'importante', rFuente, u,
    `usa ${nombre}`, resumenObservado(rFuente.malos, textoPlanoFuente), norma,
    `Seleccione el texto del cuerpo (Ctrl+E selecciona todo) y en Inicio > Fuente elija ${nombre}. Es más seguro modificar el estilo "Normal": clic derecho sobre el estilo en Inicio > Modificar > Fuente.`)));

  const rTam = evaluarPct(ps, (p) => proporcionRuns(p, (r) => r.tamanoPt !== null && Math.abs(r.tamanoPt - f.tamanoPt) < 0.01) >= 0.9);
  res.push(verificacion('formato.tamano', CAT, titulos.tamano, norma, hallazgoPct(ctx, 'formato.tamano', 'importante', rTam, u,
    `tiene letra de tamaño ${f.tamanoPt}`, resumenObservado(rTam.malos, (p) => {
      const t = p.runs.find((r) => r.texto.trim())?.tamanoPt; return t === null || t === undefined ? 'sin definir' : `${fmtNum(t)} pt`;
    }), norma, `Seleccione el texto del cuerpo y en Inicio > Tamaño de fuente escriba ${f.tamanoPt}; o modifique el estilo "Normal".`)));

  const rLin = evaluarPct(ps, (p) => p.interlineado !== null && Math.abs(p.interlineado - f.interlineado) <= TOLERANCIA_INTERLINEADO);
  res.push(verificacion('formato.interlineado', CAT, titulos.interlineado, norma, hallazgoPct(ctx, 'formato.interlineado', 'importante', rLin, u,
    `tiene interlineado de ${fmtNum(f.interlineado)}`, resumenObservado(rLin.malos, (p) =>
      p.interlineado !== null ? fmtNum(p.interlineado, 2) : `${p.interlineadoRegla === 'exact' ? 'exacto' : 'mínimo'} ${fmtNum(p.interlineadoPt ?? 0)} pt`), norma,
    `Seleccione el texto del cuerpo > Inicio > Espaciado entre líneas y párrafos > ${fmtNum(f.interlineado)}. Verifique en "Opciones de interlineado" que sea "Múltiple" con valor ${fmtNum(f.interlineado, 2)}.`)));

  if (f.justificado) {
    const rJus = evaluarPct(ps, (p) => p.alineacion === 'both');
    res.push(verificacion('formato.justificado', CAT, titulos.justificado, norma, hallazgoPct(ctx, 'formato.justificado', 'importante', rJus, u,
      'está justificado', resumenObservado(rJus.malos, (p) => ({ left: 'izquierda', center: 'centrado', right: 'derecha', otra: 'otra', both: 'justificado' })[p.alineacion]), norma,
      'Seleccione el texto del cuerpo y presione Ctrl+J (o Inicio > Justificar).')));
  }

  const tolE = TOLERANCIA_ESPACIADO_PT;
  const rEsp = evaluarPct(ps, (p) => Math.abs(p.despuesPt - f.espaciadoPt) <= tolE || Math.abs(p.antesPt - f.espaciadoPt) <= tolE);
  res.push(verificacion('formato.espaciado', CAT, titulos.espaciado, norma, hallazgoPct(ctx, 'formato.espaciado', 'importante', rEsp, u,
    `tiene ${f.espaciadoPt} pt de espaciado entre párrafos`, resumenObservado(rEsp.malos, (p) => `antes ${fmtNum(p.antesPt, 0)} / después ${fmtNum(p.despuesPt, 0)} pt`), norma,
    `Seleccione el texto del cuerpo > clic derecho > Párrafo > Espaciado: Después ${f.espaciadoPt} pt (y Antes 0 pt). Desmarque "No agregar espacio entre párrafos del mismo estilo".`)));

  if (f.sangriaPrimeraLineaCm !== null) {
    const objetivo = f.sangriaPrimeraLineaCm;
    // Las notas de tabla o figura («Nota. …») y la explicación de una ecuación («donde: …») van sin sangría
    const conSangria = ps.filter((p) => !/^\s*(nota\.|donde\s*[:,]?)/i.test(p.texto));
    const rSan = evaluarPct(conSangria, (p) => conMargen(p.sangriaPrimeraLineaCm, objetivo, 0.1));
    const comoSan = `Seleccione el texto del cuerpo > clic derecho > Párrafo > Sangría > Especial: "Primera línea" y en "En:" escriba ${fmtNum(objetivo)} cm.`;
    const hsSan = hallazgoPct(ctx, 'formato.sangria', 'importante', rSan, u,
      `tiene sangría de primera línea de ${fmtNum(objetivo)} cm`, resumenObservado(rSan.malos, (p) => `${fmtNum(p.sangriaPrimeraLineaCm, 2)} cm`), norma, comoSan);
    // Si la mayoría cumple, igual se avisa de los párrafos sueltos que no tienen la sangría
    if (!hsSan.length && rSan.malos.length) {
      const ej = rSan.malos.map((p) => ubicacion(ctx, p));
      hsSan.push(hallazgo('formato.sangria', 'sugerencia',
        `${rSan.malos.length === 1 ? 'Un párrafo no tiene' : `${rSan.malos.length} párrafos no tienen`} la sangría de primera línea de ${fmtNum(objetivo)} cm (${resumenObservado(rSan.malos, (p) => `${fmtNum(p.sangriaPrimeraLineaCm, 2)} cm`)}).`,
        norma, `Coloque el cursor en ese párrafo > clic derecho > Párrafo > Sangría > Especial: "Primera línea" y en "En:" escriba ${fmtNum(objetivo)} cm. También puede copiar el formato de un párrafo correcto con Copiar formato (brocha).`,
        { ubicacion: ej[0], ejemplos: ej.slice(1, MAX_EJEMPLOS) }));
    }
    res.push(verificacion('formato.sangria', CAT, titulos.sangria, norma, hsSan));
  }
  return res;
}

// ---------- Títulos ----------

function descTitulo(t: Titulo): string { return `«${t.parrafo.texto.trim().slice(0, 40)}»`; }

function formatoTitulos(ctx: Contexto): Verificacion[] {
  const f = ctx.perfil.formato!;
  const norma = ctx.perfil.normas.formato;
  const res: Verificacion[] = [];
  const principales = ctx.est.titulos.filter((t) => ctx.principales.has(t) && t.parrafo.idx >= ctx.est.finPortada);
  const tp = f.titulosPrincipales;
  const nombreAl = { left: 'a la izquierda', center: 'centrados' };

  const problemas: string[] = []; const ubic: string[] = [];
  for (const t of principales) {
    const p = t.parrafo;
    const probs: string[] = [];
    // Un título de una línea justificado se ve alineado a la izquierda
    const aLaIzquierda = p.alineacion === 'left' || (p.alineacion === 'both' && p.texto.trim().length <= 90);
    if (tp.alineacion === 'left' ? !aLaIzquierda : p.alineacion !== 'center') probs.push(`alineación ${p.alineacion === 'both' ? 'justificada' : p.alineacion === 'center' ? 'centrada' : p.alineacion === 'right' ? 'derecha' : 'izquierda'}`);
    if (tp.negrita && proporcionRuns(p, (r) => r.negrita) < 0.9) probs.push('sin negrita');
    if (proporcionRuns(p, (r) => r.tamanoPt !== null && Math.abs(r.tamanoPt - tp.tamanoPt) < 0.01) < 0.9) {
      const tam = p.runs.find((r) => r.texto.trim())?.tamanoPt;
      probs.push(`tamaño ${tam ?? 'sin definir'} pt`);
    }
    if (probs.length) { problemas.push(`${descTitulo(t)}: ${probs.join(', ')}`); ubic.push(ubicacion(ctx, p)); }
  }
  const tituloPrinc = `Títulos principales: ${nombreAl[tp.alineacion]}, negrita, tamaño ${tp.tamanoPt}`;
  res.push(verificacion('formato.titulos', CAT, tituloPrinc, norma, problemas.length ? [hallazgo('formato.titulos', 'importante',
    `${problemas.length} de ${principales.length} títulos principales no cumplen (deben estar ${nombreAl[tp.alineacion]}${tp.negrita ? ', en negrita' : ''} y tamaño ${tp.tamanoPt}): ${problemas.slice(0, 5).join('; ')}${problemas.length > 5 ? '…' : ''}.`,
    norma,
    `Aplique un estilo de título (Inicio > Estilos > Título 1) y modifíquelo (clic derecho > Modificar) con Times New Roman ${tp.tamanoPt}, negrita, alineación ${tp.alineacion === 'center' ? 'centrada' : 'izquierda'}, color negro. Así todos los títulos quedan iguales.`,
    { ubicacion: ubic[0], ejemplos: ubic.slice(1, 5) })] : [], principales.length ? {} : { noEvaluable: true, detalle: 'No se detectaron títulos.' }));

  // Subtítulos (informe)
  if (f.subtitulos) {
    const st = f.subtitulos;
    const subs = ctx.est.titulos.filter((t) => !ctx.principales.has(t) && !t.esEtiquetaCapitulo && t.nivel >= 2 && t.nivel <= st.maxNiveles
      && t.parrafo.idx >= ctx.est.finPortada
      && !/^anexo\s+\d+/i.test(t.limpio)); // los anexos se rotulan como tablas y figuras, no como subtítulos
    const pr: string[] = []; const ub: string[] = [];
    for (const t of subs) {
      const p = t.parrafo; const probs: string[] = [];
      // Justificado en un título de una línea se ve igual que alineado a la izquierda
      const izquierda = p.alineacion === 'left' || (p.alineacion === 'both' && p.texto.trim().length <= 90);
      if (!izquierda) probs.push('no está alineado a la izquierda');
      if (proporcionRuns(p, (r) => r.negrita) < 0.9) probs.push('sin negrita');
      if (proporcionRuns(p, (r) => r.tamanoPt !== null && Math.abs(r.tamanoPt - st.tamanoPt) < 0.01) < 0.9) probs.push(`tamaño distinto de ${st.tamanoPt} pt`);
      if (probs.length) { pr.push(`${descTitulo(t)}: ${probs.join(', ')}`); ub.push(ubicacion(ctx, p)); }
    }
    res.push(verificacion('formato.subtitulos', CAT, `Títulos de nivel 1 a 3: izquierda, negrita, tamaño ${st.tamanoPt}`, norma, pr.length ? [hallazgo('formato.subtitulos', 'importante',
      `${pr.length} de ${subs.length} subtítulos no cumplen: ${pr.slice(0, 5).join('; ')}${pr.length > 5 ? '…' : ''}.`, norma,
      `Use los estilos Título 2 y Título 3 y modifíquelos: Times New Roman ${st.tamanoPt}, negrita, alineados a la izquierda.`,
      { ubicacion: ub[0], ejemplos: ub.slice(1, 5) })] : [], subs.length ? {} : { noEvaluable: true, detalle: 'No se detectaron subtítulos.' }));

    // Niveles de numeración
    const nivel4 = ctx.est.titulos.filter((t) => (t.profundidad ?? 0) >= st.maxNiveles + 1 && t.parrafo.idx >= ctx.est.finPortada);
    res.push(verificacion('formato.niveles', CAT, `Numeración de títulos hasta el nivel ${st.maxNiveles} (1.1.1)`, norma, nivel4.length ? [hallazgo('formato.niveles', 'importante',
      `${nivel4.length} título(s) numerados con 4 o más niveles (por ejemplo ${nivel4.slice(0, 3).map((t) => `«${t.parrafo.texto.trim().slice(0, 40)}»`).join(', ')}). A partir del cuarto nivel no se usa numeración.`,
      norma, 'Quite la numeración de los títulos de cuarto nivel (seleccione el título > Inicio > Numeración multinivel > Ninguno) y use solo negrita/cursiva para diferenciarlos.',
      { ubicacion: ubicacion(ctx, nivel4[0].parrafo), ejemplos: nivel4.slice(1, 5).map((t) => ubicacion(ctx, t.parrafo)) })] : []));
  }

  // Mayúsculas en títulos (oración)
  if (tp.oracion) {
    // En las preliminares, una línea en negrita que no es una sección (membrete, nombre bajo una firma) no es un título
    const todos = ctx.est.titulos.filter((t) => !t.esEtiquetaCapitulo && t.parrafo.idx >= ctx.est.finPortada && t.nivel <= 3
      && (t.origen !== 'negrita' || ctx.principales.has(t) || t.parrafo.idx >= ctx.inicioCuerpo));
    const hsM: Hallazgo[] = [];
    // Una sola palabra en mayúsculas suele ser una sigla («TULSMA»); solo se marca si es el nombre de una sección («RESUMEN»)
    const sinonimos = todosLosSinonimos();
    const caps = todos.filter((t) => clasificarMayusculas(t.limpio, proporcionRuns(t.parrafo, (r) => r.mayusculas) >= 0.9) === 'mayusculas'
      && (t.limpio.trim().split(/\s+/).length > 1 || coincideSinonimo(normalizar(t.limpio), sinonimos)));
    const tit = todos.filter((t) => !caps.includes(t) && clasificarMayusculas(t.limpio) === 'titulo');
    if (caps.length) hsM.push(hallazgo('formato.titulos_mayusculas', 'importante',
      `${caps.length} título(s) están en MAYÚSCULAS: ${caps.slice(0, 4).map(descTitulo).join(', ')}. Debe escribirse en mayúscula solo la primera letra.`, norma,
      'Reescriba el título en minúsculas con mayúscula inicial (Inicio > Cambiar mayúsculas y minúsculas > Tipo oración). Si usa un estilo con "Todo en mayúsculas", desactívelo en Modificar estilo > Fuente.',
      { ubicacion: ubicacion(ctx, caps[0].parrafo), ejemplos: caps.slice(1, 5).map((t) => ubicacion(ctx, t.parrafo)) }));
    if (tit.length) hsM.push(hallazgo('formato.titulos_mayusculas', 'sugerencia',
      `${tit.length} título(s) parecen estar en formato "Título" (cada palabra con mayúscula): ${tit.slice(0, 4).map(descTitulo).join(', ')}. Debe llevar mayúscula solo la primera letra, salvo nombres propios y científicos.`, norma,
      'Revise el título y deje en minúscula las palabras que no sean nombres propios (Inicio > Cambiar mayúsculas y minúsculas > Tipo oración).',
      { ubicacion: ubicacion(ctx, tit[0].parrafo), ejemplos: tit.slice(1, 5).map((t) => ubicacion(ctx, t.parrafo)) }));
    res.push(verificacion('formato.titulos_mayusculas', CAT, 'Títulos con solo la primera letra en mayúscula', norma, hsM));
  }
  return res;
}

// ---------- Referencias ----------

function formatoReferencias(ctx: Contexto): Verificacion[] {
  const f = ctx.perfil.formato!;
  const norma = ctx.perfil.normas.referencias ?? ctx.perfil.normas.formato;
  const refs = ctx.refs;
  const u = f.umbralCumplimiento;
  if (!refs || !refs.entradas.length) {
    return [
      verificacion('formato.refs_interlineado', CAT, 'Referencias a interlineado sencillo', norma, [], { noEvaluable: true, detalle: 'No se encontró la lista de referencias.' }),
      verificacion('formato.refs_sangria', CAT, 'Referencias con sangría francesa', norma, [], { noEvaluable: true, detalle: 'No se encontró la lista de referencias.' }),
    ];
  }
  const res: Verificacion[] = [];
  const n = refs.entradas.length;
  const rLin = evaluarPct(refs.entradas, (p) => p.interlineado !== null && Math.abs(p.interlineado - f.referencias.interlineado) <= TOLERANCIA_INTERLINEADO);
  const hs1: Hallazgo[] = [];
  if (rLin.pct < u) {
    const ej = rLin.malos.slice(0, 5).map((p) => ubicacion(ctx, p));
    hs1.push(hallazgo('formato.refs_interlineado', 'importante',
      `Solo el ${Math.round(rLin.pct * 100)} % de las referencias (${n - rLin.malos.length} de ${n}) tiene interlineado sencillo. Se encontró: ${resumenObservado(rLin.malos, (p) => p.interlineado !== null ? fmtNum(p.interlineado, 2) : `${p.interlineadoRegla === 'exact' ? 'exacto' : 'mínimo'} ${fmtNum(p.interlineadoPt ?? 0)} pt`)}.`,
      norma, 'Seleccione la lista de referencias > clic derecho > Párrafo > Espaciado entre líneas: "Sencillo".', { ubicacion: ej[0], ejemplos: ej.slice(1) }));
  }
  res.push(verificacion('formato.refs_interlineado', CAT, 'Referencias a interlineado sencillo', norma, hs1));
  const rSan = evaluarPct(refs.entradas, (p) => p.sangriaFrancesaCm >= 0.5);
  const hs2: Hallazgo[] = [];
  if (rSan.pct < u) {
    const ej = rSan.malos.slice(0, 5).map((p) => ubicacion(ctx, p));
    hs2.push(hallazgo('formato.refs_sangria', 'importante',
      `Solo el ${Math.round(rSan.pct * 100)} % de las referencias (${n - rSan.malos.length} de ${n}) tiene sangría francesa.`, norma,
      'Seleccione la lista de referencias > clic derecho > Párrafo > Sangría > Especial: "Francesa" con 1,27 cm.', { ubicacion: ej[0], ejemplos: ej.slice(1) }));
  }
  res.push(verificacion('formato.refs_sangria', CAT, 'Referencias con sangría francesa', norma, hs2));
  return res;
}

// ---------- Paginación, páginas nuevas, tablas y figuras (informe) ----------

function seccionDe(ctx: Contexto, idx: number): number {
  const s = ctx.doc.secciones;
  for (let i = 0; i < s.length; i++) if (s[i].ultimoParrafo >= idx) return i;
  return Math.max(0, s.length - 1);
}

function paginacion(ctx: Contexto): Verificacion[] {
  const norma = ctx.perfil.normas.formato;
  const secs = ctx.doc.secciones;
  const res: Verificacion[] = [];
  const intro = ctx.encontradas.get('introduccion')?.[0];
  const idxCuerpo = seccionDe(ctx, intro ? intro.titulo.parrafo.idx : ctx.inicioCuerpo);
  const cuerpo = secs[idxCuerpo];

  // número de página inferior derecha
  const t1 = 'Número de página en la parte inferior derecha';
  if (!cuerpo) {
    res.push(verificacion('formato.paginacion_pie', CAT, t1, norma, [], { noEvaluable: true }));
  } else {
    const pie = cuerpo.footers.default;
    let h: Hallazgo | null = null;
    if (!pie || !pie.tieneCampoPagina) h = hallazgo('formato.paginacion_pie', 'importante', 'El cuerpo del documento no tiene numeración de páginas en el pie de página.', norma,
      'Insertar > Número de página > Final de página > Número sin formato 3 (derecha). Haga doble clic en el pie de página para editarlo.', { ubicacion: 'Pie de página' });
    else if (!(pie.alineacion === 'right' || pie.tabulaciones >= 2)) h = hallazgo('formato.paginacion_pie', 'importante',
      'El número de página no está alineado a la derecha del pie de página.', norma,
      'Haga doble clic en el pie de página, seleccione el número y presione Ctrl+D (alinear a la derecha), o use Insertar > Número de página > Final de página > Número sin formato 3.', { ubicacion: 'Pie de página' });
    res.push(verificacion('formato.paginacion_pie', CAT, t1, norma, h ? [h] : []));
  }

  // romanos en preliminares y arábigos en el cuerpo
  const t2 = 'Números romanos en preliminares y arábigos en el cuerpo';
  const esRom = (fmt: string | null): boolean => fmt === 'lowerRoman' || fmt === 'upperRoman';
  const idxRoman = secs.findIndex((s, i) => i < idxCuerpo && esRom(s.numFmt));
  const cuerpoArabigo = cuerpo && !esRom(cuerpo.numFmt);
  let h2: Hallazgo | null = null;
  if (secs.length < 2 || idxRoman < 0 || !cuerpoArabigo || idxRoman >= idxCuerpo) {
    h2 = hallazgo('formato.paginacion_romanos', 'importante',
      secs.length < 2
        ? 'El documento tiene una sola sección de Word, por lo que no es posible usar números romanos en las preliminares y arábigos en el cuerpo.'
        : idxRoman < 0 ? 'Las páginas preliminares no usan números romanos.' : 'El cuerpo del documento no usa números arábigos.',
      norma,
      'Inserte un salto de sección (Diseño > Saltos > Página siguiente) antes de la Introducción. En el pie de página de las preliminares: Insertar > Número de página > Formato del número de página > i, ii, iii. En el pie del cuerpo, desactive "Vincular al anterior" y elija formato 1, 2, 3 con "Iniciar en: 1".',
      { ubicacion: 'Pie de página / saltos de sección' });
  }
  res.push(verificacion('formato.paginacion_romanos', CAT, t2, norma, h2 ? [h2] : []));

  // primera página sin número
  const t3 = 'La primera página (portada) no lleva número';
  const s0 = secs[0];
  let h3: Hallazgo | null = null;
  if (s0) {
    const sinNumeroEnPrimera = s0.titlePg ? !(s0.footers.first?.tieneCampoPagina) : !(s0.footers.default?.tieneCampoPagina);
    if (!sinNumeroEnPrimera) h3 = hallazgo('formato.paginacion_primera', 'importante', 'La primera página lleva número de página.', norma,
      'Haga doble clic en el pie de página de la portada y marque "Primera página diferente" (pestaña Diseño de encabezado y pie de página); deje vacío el pie de la primera página.', { ubicacion: 'Portada · pie de página' });
  }
  res.push(verificacion('formato.paginacion_primera', CAT, t3, norma, h3 ? [h3] : [], s0 ? {} : { noEvaluable: true }));
  return res;
}

function inicioNuevaPagina(ctx: Contexto, p: Parrafo): boolean {
  const { parrafos, secciones } = ctx.doc;
  if (p.saltoPaginaAntes) return true;
  // Word registró al guardar que el título quedó al inicio de una página (p. ej. empujado con párrafos vacíos)
  if (p.paginaRenderizadaAlInicio) return true;
  let i = p.idx - 1;
  let membrete = 0;
  if (i < 0) return true;
  // sección nueva (tipo != continuous) que empieza en este párrafo
  const prev = secciones.findIndex((s) => s.ultimoParrafo === i);
  if (prev >= 0 && secciones[prev + 1] && secciones[prev + 1].tipo !== 'continuous') return true;
  while (i >= 0) {
    const q = parrafos[i];
    if (q.enTabla) { i--; continue; }
    if (q.contieneSaltoPagina) return true;
    const finSec = secciones.findIndex((s) => s.ultimoParrafo === i);
    if (finSec >= 0 && secciones[finSec + 1] && secciones[finSec + 1].tipo !== 'continuous') return true;
    if (q.texto.trim() || q.tieneImagen) {
      // Membrete institucional sobre el título («Universidad Técnica de Manabí / Facultad…», con o sin logo): líneas cortas centradas;
      // cuenta como inicio de página si el membrete empieza la página
      if (membrete < 3 && q.alineacion === 'center' && contarPalabras(q.texto) <= 8 && !/[.:;]$/.test(q.texto.trim())) {
        if (q.saltoPaginaAntes || q.paginaRenderizadaAlInicio) return true;
        membrete++; i--; continue;
      }
      return false;
    }
    i--;
  }
  return true;
}

/** Un título principal escrito en dos párrafos seguidos («Certificación del Tribuna» + «l de defensa»). */
function titulosPartidos(ctx: Contexto): Verificacion {
  const norma = ctx.perfil.normas.formato;
  const lista = ctx.est.titulos.filter((t) => ctx.principales.has(t) && !t.esEtiquetaCapitulo && t.parrafo.idx > ctx.est.finPortada);
  const partidos: [Titulo, Titulo][] = [];
  for (let i = 1; i < lista.length; i++) {
    const a = lista[i - 1]; const b = lista[i];
    if (b.parrafo.idx === a.parrafo.idx + 1 && a.nivel === b.nivel && a.parrafo.estiloNombre === b.parrafo.estiloNombre) partidos.push([a, b]);
  }
  return verificacion('formato.titulo_partido', CAT, 'Cada título en un solo párrafo', norma, partidos.length ? [hallazgo('formato.titulo_partido', 'sugerencia',
    `${partidos.length === 1 ? 'Un título parece estar dividido' : `${partidos.length} títulos parecen estar divididos`} en dos párrafos: ${partidos.slice(0, 3).map(([a, b]) => `«${a.parrafo.texto.trim()}» + «${b.parrafo.texto.trim()}»`).join('; ')}.`, norma,
    'Una las dos líneas en un solo párrafo (borre el salto de párrafo entre ellas). Así el título aparece completo en el índice.',
    { ubicacion: ubicacion(ctx, partidos[0][0].parrafo), ejemplos: partidos.slice(1, 5).map(([a]) => ubicacion(ctx, a.parrafo)) })] : []);
}

function seccionesNuevaPagina(ctx: Contexto): Verificacion {
  const norma = ctx.perfil.normas.formato;
  const titulo = 'Cada sección principal inicia en página nueva';
  const lista = ctx.est.titulos.filter((t) => ctx.principales.has(t) && t.parrafo.idx > ctx.est.finPortada);
  const malos: Titulo[] = [];
  for (let i = 0; i < lista.length; i++) {
    const t = lista[i];
    // un título de capítulo ("Marco teórico") inmediatamente después de "Capítulo I" se evalúa en la etiqueta
    const ant = lista[i - 1];
    if (ant && ant.esEtiquetaCapitulo && ctx.doc.parrafos.slice(ant.parrafo.idx + 1, t.parrafo.idx).every((q) => !q.texto.trim())) continue;
    if (!inicioNuevaPagina(ctx, t.parrafo)) malos.push(t);
  }
  const hs = malos.length ? [hallazgo('formato.pagina_nueva', 'importante',
    `${malos.length} sección(es) principal(es) no inician en página nueva: ${malos.slice(0, 5).map(descTitulo).join(', ')}.`, norma,
    'Coloque el cursor al inicio del título y use Insertar > Salto de página (Ctrl+Entrar). Mejor aún: en el estilo del título, Párrafo > Líneas y saltos de página > "Salto de página anterior".',
    { ubicacion: ubicacion(ctx, malos[0].parrafo), ejemplos: malos.slice(1, 5).map((t) => ubicacion(ctx, t.parrafo)) })] : [];
  return verificacion('formato.pagina_nueva', CAT, titulo, norma, hs, lista.length ? {} : { noEvaluable: true });
}

function noVacio(ctx: Contexto, desde: number, paso: 1 | -1): Parrafo | null {
  const { parrafos } = ctx.doc;
  for (let i = desde; i >= 0 && i < parrafos.length; i += paso) {
    const p = parrafos[i];
    if (p.enTabla) continue;
    if (p.texto.trim() || p.tieneImagen) return p;
  }
  return null;
}

function tablasFiguras(ctx: Contexto): Verificacion[] {
  const norma = ctx.perfil.normas.formato;
  const { doc } = ctx;
  const res: Verificacion[] = [];
  const reTabla = /^\s*tabla\s+(\d+)/i;
  const reFigura = /^\s*(figura|ilustraci[oó]n|gr[aá]fico|gr[aá]fica)\s+(\d+)/i;
  const ini = doc.parrafos[ctx.inicioCuerpo]?.posElemento ?? 0;
  const fin = doc.parrafos[Math.min(ctx.finCuerpo, doc.parrafos.length - 1)]?.posElemento ?? Infinity;
  const probT: string[] = []; const ubT: string[] = [];
  doc.elementos.forEach((e, pos) => {
    if (e.tipo !== 'tbl' || pos < ini || pos > fin) return;
    // párrafo no vacío anterior (elemento previo)
    let ant: Parrafo | null = null; let sig: Parrafo | null = null;
    for (let k = pos - 1; k >= 0; k--) { const el = doc.elementos[k]; if (el.tipo === 'tbl') break; if (el.p.texto.trim()) { ant = el.p; break; } }
    for (let k = pos + 1; k < doc.elementos.length; k++) { const el = doc.elementos[k]; if (el.tipo === 'tbl') break; if (el.p.texto.trim()) { sig = el.p; break; } }
    const resumen = e.t.texto.trim().slice(0, 30);
    if (ant && RE_CAPTION.test(ant.texto) && reTabla.test(ant.texto)) return;
    if (sig && reTabla.test(sig.texto)) { probT.push(`tabla «${resumen}…» con el título debajo`); ubT.push(ubicacion(ctx, sig)); }
    else { probT.push(`tabla «${resumen}…» sin título "Tabla N"`); ubT.push(ant ? ubicacion(ctx, ant) : 'Cuerpo del documento'); }
  });
  res.push(verificacion('formato.tablas_titulo', CAT, 'Tablas con título arriba (Tabla N)', norma, probT.length ? [hallazgo('formato.tablas_titulo', 'importante',
    `${probT.length} tabla(s) sin el título correcto en la parte superior: ${probT.slice(0, 4).join('; ')}.`, norma,
    'Escriba sobre la tabla el título con el formato "Tabla 1. Descripción" (o clic derecho > Insertar título > Rótulo "Tabla" > Posición "Sobre el elemento seleccionado"), en Times New Roman 12, interlineado sencillo.',
    { ubicacion: ubT[0], ejemplos: ubT.slice(1, 4) })] : [], ctx.hayTablas ? {} : { noEvaluable: true, detalle: 'No se detectaron tablas en el cuerpo.' }));

  const probF: string[] = []; const ubF: string[] = [];
  for (const p of doc.parrafos) {
    if (!p.tieneImagen || p.enTabla || p.idx < ctx.inicioCuerpo || p.idx >= ctx.finCuerpo) continue;
    const sig = noVacio(ctx, p.idx + 1, 1);
    const ant = noVacio(ctx, p.idx - 1, -1);
    if (sig && reFigura.test(sig.texto)) continue;
    if (p.texto.trim() && reFigura.test(p.texto)) continue; // imagen y título en el mismo párrafo
    if (ant && reFigura.test(ant.texto)) { probF.push('figura con el título arriba'); ubF.push(ubicacion(ctx, ant)); }
    else { probF.push('figura sin título "Figura N"'); ubF.push(sig ? ubicacion(ctx, sig) : ubicacion(ctx, p)); }
  }
  res.push(verificacion('formato.figuras_titulo', CAT, 'Figuras con título abajo (Figura N)', norma, probF.length ? [hallazgo('formato.figuras_titulo', 'importante',
    `${probF.length} figura(s) sin el título correcto en la parte inferior: ${[...new Set(probF)].join('; ')}.`, norma,
    'Escriba bajo la figura el título con el formato "Figura 1. Descripción" (o clic derecho > Insertar título > Rótulo "Figura" > Posición "Debajo del elemento seleccionado").',
    { ubicacion: ubF[0], ejemplos: ubF.slice(1, 4) })] : [], ctx.hayFiguras ? {} : { noEvaluable: true, detalle: 'No se detectaron figuras en el cuerpo.' }));

  // numeración correlativa y citación previa
  const leyendas: { tipo: 'Tabla' | 'Figura'; n: number; p: Parrafo }[] = [];
  for (const p of doc.parrafos) {
    if (p.enTabla || p.idx < ctx.inicioCuerpo || p.idx >= ctx.finCuerpo) continue;
    const t = p.texto.trim();
    const mt = reTabla.exec(t); const mf = reFigura.exec(t);
    if (mt) leyendas.push({ tipo: 'Tabla', n: parseInt(mt[1], 10), p });
    else if (mf) leyendas.push({ tipo: 'Figura', n: parseInt(mf[2], 10), p });
  }
  const probN: string[] = []; const ubN: string[] = [];
  for (const tipo of ['Tabla', 'Figura'] as const) {
    const seq = leyendas.filter((l) => l.tipo === tipo);
    seq.forEach((l, i) => { if (l.n !== i + 1 && !probN.some((x) => x.startsWith(tipo))) { probN.push(`${tipo}: se esperaba ${i + 1} y aparece ${l.n}`); ubN.push(ubicacion(ctx, l.p)); } });
  }
  res.push(verificacion('formato.numeracion_tf', CAT, 'Numeración arábiga correlativa de tablas y figuras', norma, probN.length ? [hallazgo('formato.numeracion_tf', 'importante',
    `La numeración de tablas/figuras no es correlativa (${probN.join('; ')}).`, norma,
    'Renumere los títulos 1, 2, 3… en orden de aparición. Si usa "Insertar título", seleccione todo (Ctrl+E) y presione F9 para actualizar los campos.', { ubicacion: ubN[0], ejemplos: ubN.slice(1) })] : [],
    leyendas.length ? {} : { noEvaluable: true }));

  const probC: string[] = []; const ubC: string[] = [];
  for (const l of leyendas) {
    const re = new RegExp(String.raw`\b${l.tipo === 'Tabla' ? 'Tabla' : '(?:Figura|Ilustración|Gráfico|Gráfica)'}\s+${l.n}(?!\d)`);
    const cita = doc.parrafos.find((q) => q.idx >= ctx.inicioCuerpo && q.idx < l.p.idx && !q.enTabla && !RE_CAPTION.test(q.texto.trim()) && re.test(q.texto));
    if (!cita) { probC.push(`${l.tipo} ${l.n}`); ubC.push(ubicacion(ctx, l.p)); }
  }
  res.push(verificacion('formato.citacion_tf', CAT, 'Tablas y figuras citadas en el texto antes de aparecer', norma, probC.length ? [hallazgo('formato.citacion_tf', 'importante',
    `No se encontró una mención previa en el texto (con inicial mayúscula, p. ej. "Tabla 1") de: ${probC.slice(0, 8).join(', ')}.`, norma,
    'Antes de insertar cada tabla o figura, cite en el párrafo: "…como se observa en la Tabla 1". La tabla/figura debe ubicarse después del párrafo donde se cita por primera vez.',
    { ubicacion: ubC[0], ejemplos: ubC.slice(1, 4) })] : [], leyendas.length ? {} : { noEvaluable: true }));
  return res;
}

// ---------- Numeración correlativa de títulos (1., 1.1., 1.2., 2.…) ----------

function numeracionTitulos(ctx: Contexto): Verificacion {
  const norma = ctx.perfil.normas.formato;
  const titulo = 'Títulos numerados en orden, sin saltos ni repeticiones';
  const lista = ctx.est.titulos.filter((t) => !t.esEtiquetaCapitulo && t.parrafo.idx >= ctx.est.finPortada && !esTOC(t.parrafo));
  const probs: string[] = []; const ub: string[] = [];
  let prev: number[] | null = null; let n = 0;
  for (const t of lista) {
    const m = /^\s*(\d+(?:\.\s?\d+)*)\.?\s+\S/.exec(t.parrafo.texto);
    if (!m) {
      // Un título principal sin número («Capítulo II: Metodología») reinicia la secuencia
      if (t.nivel <= 1 || ctx.principales.has(t)) prev = null;
      continue;
    }
    const nums = m[1].replace(/\s/g, '').split('.').map((x) => parseInt(x, 10));
    n++;
    if (prev) {
      const k = nums.length;
      const p0: number[] = prev;
      const esperado: number[] = k > p0.length ? [...p0, ...Array<number>(k - p0.length).fill(1)] : [...p0.slice(0, k - 1), p0[k - 1] + 1];
      const ok = nums.every((x, i) => x === esperado[i]);
      if (!ok && !(k === 1 && nums[0] > p0[0])) { // un capítulo puede saltar si sus títulos no se detectaron
        const rep = nums.length === p0.length && nums.every((x, i) => x === p0[i]);
        probs.push(`«${t.parrafo.texto.trim().slice(0, 40)}» ${rep ? 'repite el número anterior' : `va después de ${p0.join('.')} (se esperaba ${esperado.join('.')})`}`);
        ub.push(ubicacion(ctx, t.parrafo));
      }
    }
    prev = nums;
  }
  return verificacion('formato.numeracion_titulos', CAT, titulo, norma, probs.length ? [hallazgo('formato.numeracion_titulos', 'sugerencia',
    `${probs.length} título(s) con numeración repetida o fuera de orden: ${probs.slice(0, 4).join('; ')}.`, norma,
    'Revise la numeración de los títulos para que sea correlativa (1., 1.1., 1.2., 2.…). Si usa numeración automática (Inicio > Lista multinivel), Word la mantiene en orden.',
    { ubicacion: ub[0], ejemplos: ub.slice(1, 5) })] : [], n ? {} : { noEvaluable: true, detalle: 'No hay títulos numerados.' });
}

// ---------- Anexos (Anexo 5: sin numeración de página; rotulados como tablas y figuras) ----------

const RE_ANEXO = /^\s*anexo\s+(\d+)\s*([.:\-–—]?)\s*(.*)$/i;

function anexos(ctx: Contexto): Verificacion[] {
  const norma = ctx.perfil.normas.formato;
  const sec = ctx.encontradas.get('anexos')?.[0];
  const t1 = 'Anexos sin número de página';
  const t2 = 'Anexos rotulados y numerados en orden (Anexo 1. Descripción)';
  if (!sec) {
    const detalle = 'No se encontró la sección de Anexos.';
    return [verificacion('formato.anexos_paginacion', CAT, t1, norma, [], { noEvaluable: true, detalle }),
      verificacion('formato.anexos_rotulos', CAT, t2, norma, [], { noEvaluable: true, detalle })];
  }
  const res: Verificacion[] = [];
  const { secciones, parrafos } = ctx.doc;
  const inicio = sec.titulo.parrafo.idx;

  // Paginación: ninguna sección de Word que contenga páginas de los anexos debe mostrar el número
  const iSec = seccionDe(ctx, inicio);
  const conNumero = secciones.slice(iSec).some((s) => s.footers.default?.tieneCampoPagina || s.footers.first?.tieneCampoPagina || s.footers.even?.tieneCampoPagina);
  res.push(verificacion('formato.anexos_paginacion', CAT, t1, norma, conNumero ? [hallazgo('formato.anexos_paginacion', 'importante',
    'Las páginas de los Anexos llevan número de página; la sección de Anexos no debe numerarse.', norma,
    'Inserte un salto de sección antes del título «Anexos» (Diseño > Saltos > Página siguiente). En el pie de página de los anexos desactive "Vincular al anterior" y borre el número de página.',
    { ubicacion: ubicacion(ctx, sec.titulo.parrafo) })] : [], secciones.length ? {} : { noEvaluable: true }));

  // Rótulos: «Anexo N. Descripción», numeración 1, 2, 3…
  const rotulos = parrafos.filter((p) => p.idx > inicio && !esTOC(p) && RE_ANEXO.test(p.texto.trim()));
  const hs: Hallazgo[] = [];
  if (rotulos.length) {
    const nums = rotulos.map((p) => parseInt(RE_ANEXO.exec(p.texto.trim())![1], 10));
    const fueraDeOrden = rotulos.filter((_, i) => nums[i] !== i + 1);
    if (fueraDeOrden.length) hs.push(hallazgo('formato.anexos_rotulos', 'importante',
      `Los anexos no están numerados en orden 1, 2, 3…: se encontró ${nums.map((n) => `Anexo ${n}`).join(', ')}.`, norma,
      'Numere los anexos con números arábigos correlativos en el orden en que aparecen (Anexo 1, Anexo 2…).',
      { ubicacion: ubicacion(ctx, fueraDeOrden[0]) }));
    const sinDesc = rotulos.filter((p) => { const m = RE_ANEXO.exec(p.texto.trim())!; return !m[2] || m[3].trim().length < 3; });
    if (sinDesc.length) {
      const ej = sinDesc.map((p) => ubicacion(ctx, p));
      hs.push(hallazgo('formato.anexos_rotulos', 'sugerencia',
        `${sinDesc.length === 1 ? 'Un anexo no tiene' : `${sinDesc.length} anexos no tienen`} el rótulo completo con número y descripción, como en las tablas y figuras («Anexo 1. Descripción»).`, norma,
        'Escriba el rótulo de cada anexo con el formato «Anexo 1. Descripción del anexo».', { ubicacion: ej[0], ejemplos: ej.slice(1, MAX_EJEMPLOS) }));
    }
  } else if (parrafos.some((p) => p.idx > inicio && (p.texto.trim() || p.tieneImagen))) {
    hs.push(hallazgo('formato.anexos_rotulos', 'sugerencia', 'No se encontraron rótulos «Anexo 1.», «Anexo 2.»… en la sección de Anexos.', norma,
      'Identifique cada anexo como las tablas y figuras: «Anexo 1. Descripción del anexo».', { ubicacion: ubicacion(ctx, sec.titulo.parrafo) }));
  }
  res.push(verificacion('formato.anexos_rotulos', CAT, t2, norma, hs, rotulos.length ? { detalle: `${rotulos.length} anexos` } : {}));
  return res;
}

export function reglasFormato(ctx: Contexto): Verificacion[] {
  const f = ctx.perfil.formato;
  if (!f) return [];
  const v: Verificacion[] = [formatoHoja(ctx), formatoMargenes(ctx), ...formatoCuerpo(ctx), ...formatoTitulos(ctx), ...formatoReferencias(ctx)];
  v.push(numeracionTitulos(ctx));
  if (f.paginacion) v.push(...paginacion(ctx));
  if (f.seccionesEnPaginaNueva) v.push(seccionesNuevaPagina(ctx));
  v.push(titulosPartidos(ctx));
  if (f.tablasFiguras) v.push(...tablasFiguras(ctx));
  if (f.paginacion && ctx.perfil.secciones.some((x) => x.id === 'anexos')) v.push(...anexos(ctx));
  return v;
}

export type { Hallazgo };
