import { MAX_EJEMPLOS } from '../config';
import { principal, ubicacion, type Contexto } from './contexto';
import { analizarEntrada, citaCoincide, extraerCitas, type Cita, type EntradaRef } from './citas';
import type { Hallazgo, Verificacion } from './tipos';
import { fmtPct, hallazgo, verificacion } from './util';
import type { Parrafo } from '../lector/tipos';
import { normalizar, sinTildes } from '../lector/texto';

const CAT = 'Referencias' as const;

function citasDeParrafos(ps: Parrafo[]): Cita[] {
  return ps.flatMap((p) => extraerCitas(p.texto));
}

function distintas(citas: Cita[]): Cita[] {
  const vistos = new Map<string, Cita>();
  for (const c of citas) vistos.set(`${c.clave}|${c.anio}${c.sufijo}`, c);
  return [...vistos.values()];
}

const numAnio = (a: string): number | null => (/^\d{4}$/.test(a) ? parseInt(a, 10) : null);

export function reglasReferencias(ctx: Contexto): Verificacion[] {
  const p = ctx.perfil;
  const cfg = p.referencias;
  const norma = p.normas.referencias ?? p.normas.estructura;
  const res: Verificacion[] = [];
  if (!cfg) return res;

  const entradasP = ctx.refs?.entradas ?? [];
  const entradas: { p: Parrafo; e: EntradaRef }[] = entradasP.map((q) => ({ p: q, e: analizarEntrada(q.texto) }));
  const sinLista = !ctx.refs;
  const noEval = (id: string, t: string): Verificacion => verificacion(id, CAT, t, norma, [], { noEvaluable: true, detalle: 'No se encontró la lista de referencias.' });

  if (sinLista) {
    res.push(noEval('refs.total', `Mínimo ${cfg.minTotal} referencias`));
    res.push(noEval('refs.recientes10', `Al menos ${Math.round(cfg.pctUltimos10 * 100)} % de los últimos 10 años`));
    if (cfg.minUltimos5) res.push(noEval('refs.recientes5', `Al menos ${cfg.minUltimos5} referencias de los últimos 5 años`));
  } else {
    const n = entradas.length;
    res.push(verificacion('refs.total', CAT, `Mínimo ${cfg.minTotal} referencias`, norma, n < cfg.minTotal ? [hallazgo('refs.total', 'critico',
      `La lista tiene ${n} referencia(s) y se exige un mínimo de ${cfg.minTotal}.`, norma,
      'Agregue referencias científicas pertinentes (artículos, libros, capítulos de libro o tesis de maestría/doctorado) y cíteles en el texto. Use buscadores como Google Académico, Scopus o SciELO.',
      { ubicacion: ubicacion(ctx, ctx.refs!.titulo.parrafo) })] : [], { detalle: `${n} referencias` }));

    const conAnio = entradas.filter((x) => x.e.anio !== null);
    const sinAnio = entradas.filter((x) => x.e.anio === null);
    const limite10 = ctx.anioActual - 10;
    const limite5 = ctx.anioActual - 5;
    const rec10 = conAnio.filter((x) => { const a = numAnio(x.e.anio!); return a !== null && a >= limite10; }).length
      + conAnio.filter((x) => x.e.anio === 'en prensa').length;
    const pct = conAnio.length ? rec10 / conAnio.length : 0;
    res.push(verificacion('refs.recientes10', CAT, `Al menos ${Math.round(cfg.pctUltimos10 * 100)} % de las referencias de los últimos 10 años (desde ${limite10})`, norma,
      conAnio.length && pct < cfg.pctUltimos10 ? [hallazgo('refs.recientes10', 'critico',
        `Solo el ${fmtPct(pct)} de las referencias (${rec10} de ${conAnio.length}) son de los últimos 10 años (${limite10}–${ctx.anioActual}); se exige al menos ${Math.round(cfg.pctUltimos10 * 100)} %.`, norma,
        'Reemplace o complemente las referencias antiguas con publicaciones recientes sobre el mismo tema (busque en Google Académico filtrando por "Desde ' + limite10 + '").',
        { ubicacion: ubicacion(ctx, ctx.refs!.titulo.parrafo) })] : [], conAnio.length ? { detalle: `${fmtPct(pct)} (${rec10} de ${conAnio.length})` } : { noEvaluable: true }));

    if (cfg.minUltimos5) {
      const rec5 = conAnio.filter((x) => { const a = numAnio(x.e.anio!); return a !== null && a >= limite5; }).length;
      res.push(verificacion('refs.recientes5', CAT, `Al menos ${cfg.minUltimos5} referencias de los últimos 5 años (desde ${limite5})`, norma, rec5 < cfg.minUltimos5 ? [hallazgo('refs.recientes5', 'importante',
        `Hay ${rec5} referencia(s) de los últimos 5 años (${limite5}–${ctx.anioActual}) y se exigen al menos ${cfg.minUltimos5}.`, norma,
        'Incorpore publicaciones de los últimos cinco años en el marco teórico y en la lista de referencias.', { ubicacion: ubicacion(ctx, ctx.refs!.titulo.parrafo) })] : [], { detalle: `${rec5} referencias` }));
    }

    res.push(verificacion('refs.sin_anio', CAT, 'Año identificable en todas las referencias', norma, sinAnio.length ? [hallazgo('refs.sin_anio', 'sugerencia',
      `No se pudo identificar el año en ${sinAnio.length} referencia(s) (p. ej. «${sinAnio[0].e.texto.slice(0, 50)}…»). Use el formato Autor, A. (2020).`, norma,
      'Escriba el año entre paréntesis después de los autores: Apellido, A. (2020). Si no tiene fecha, use (s.f.).',
      { ubicacion: ubicacion(ctx, sinAnio[0].p), ejemplos: sinAnio.slice(1, MAX_EJEMPLOS).map((x) => ubicacion(ctx, x.p)) })] : []));

    // APA básico
    const apa = (id: string, titulo: string, sev: Hallazgo['severidad'], malos: typeof entradas, msg: string, como: string): Verificacion =>
      verificacion(id, CAT, titulo, norma, malos.length ? [hallazgo(id, sev, `${malos.length} de ${n} referencias ${msg}`, norma, como,
        { ubicacion: ubicacion(ctx, malos[0].p), ejemplos: malos.slice(1, MAX_EJEMPLOS).map((x) => ubicacion(ctx, x.p)) })] : []);
    res.push(apa('refs.apa_autor', 'APA: la referencia inicia con el autor', 'importante',
      entradas.filter((x) => !/^(?:(?:de|del|de la|van|van der|von|da|di|du|le|la|dos|das)\s+)?[A-ZÁÉÍÓÚÑ"“]/.test(x.e.texto) || x.e.autoresNorm.length < 2 || /^\d/.test(x.e.texto)),
      'no inician con el apellido del autor (o institución).', 'Inicie cada referencia con Apellido, Inicial. del primer autor (APA 7.ª edición).'));
    res.push(apa('refs.apa_anio', 'APA: año entre paréntesis después de los autores', 'importante',
      entradas.filter((x) => !/(^|[.)\s])\((?:\d{4}[a-z]?|s\.\s?f\.|en prensa)\)/i.test(x.e.texto) || x.e.autoresNorm.length < 2),
      'no tienen el año entre paréntesis inmediatamente después de los autores.', 'Use el formato: Apellido, A. A., & Apellido, B. (2020). Título. Revista, vol(núm), páginas.'));
    res.push(apa('refs.apa_punto', 'APA: la referencia termina con punto (o URL/DOI)', 'sugerencia',
      entradas.filter((x) => !/(\.|https?:\/\/\S+)$/.test(x.e.texto)),
      'no terminan con punto final (las que terminan en URL o DOI no llevan punto).', 'Agregue el punto final a la referencia (excepto si termina en URL o DOI).'));
    res.push(apa('refs.apa_doi', 'APA: DOI en formato https://doi.org/', 'sugerencia',
      entradas.filter((x) => /doi/i.test(x.e.texto) && !/https:\/\/doi\.org\/10\./i.test(x.e.texto)),
      'mencionan un DOI que no está en el formato https://doi.org/10.xxxx.', 'Escriba el DOI como enlace: https://doi.org/10.xxxx/xxxxx (sin "doi:" ni "dx.doi.org").'));
    res.push(apa('refs.apa_etal', 'APA: autores completos en la lista (sin «et al.»)', 'importante',
      entradas.filter((x) => /\bet\.?\s+al\b/i.test(x.e.autoresNorm)),
      'usan «et al.» en la lista. En la lista de referencias se escriben todos los autores (hasta 20); «et al.» solo se usa en las citas del texto.',
      'Reemplace «et al.» por los apellidos e iniciales de todos los autores, tal como aparecen en la publicación.'));

    // Referencias repetidas
    const clave = (t: string): string => sinTildes(t).toLowerCase().replace(/https?:\/\/\S+/g, '').replace(/[^a-z0-9]/g, '').slice(0, 120);
    const vistas = new Map<string, Parrafo>();
    const repetidas: { p: Parrafo; original: Parrafo }[] = [];
    for (const x of entradas) {
      const k = clave(x.e.texto);
      if (k.length < 15) continue;
      const prev = vistas.get(k);
      if (prev) repetidas.push({ p: x.p, original: prev }); else vistas.set(k, x.p);
    }
    res.push(verificacion('refs.repetidas', CAT, 'Sin referencias repetidas en la lista', norma, repetidas.length ? [hallazgo('refs.repetidas', 'importante',
      `${repetidas.length} referencia(s) aparecen repetidas en la lista (p. ej. «${repetidas[0].p.texto.trim().slice(0, 50)}…»).`, norma,
      'Elimine las referencias duplicadas: cada fuente se incluye una sola vez en la lista.',
      { ubicacion: ubicacion(ctx, repetidas[0].p), ejemplos: repetidas.slice(1, MAX_EJEMPLOS).map((x) => ubicacion(ctx, x.p)) })] : []));

    // Orden alfabético por el apellido del primer autor
    const apellido = (e: EntradaRef): string => sinTildes(e.autoresNorm.split(',')[0]).toLowerCase().replace(/[^a-z ]/g, '').trim();
    const fuera: Parrafo[] = [];
    for (let i = 1; i < entradas.length; i++) {
      const a = apellido(entradas[i - 1].e); const b = apellido(entradas[i].e);
      if (a && b && a.localeCompare(b, 'es') > 0) fuera.push(entradas[i].p);
    }
    res.push(verificacion('refs.orden', CAT, 'Lista en orden alfabético por apellido del primer autor', norma, fuera.length ? [hallazgo('refs.orden', 'sugerencia',
      `${fuera.length === 1 ? 'Una referencia no está' : `${fuera.length} referencias no están`} en orden alfabético (p. ej. «${fuera[0].texto.trim().slice(0, 50)}…»).`, norma,
      'Ordene la lista alfabéticamente por el apellido del primer autor (seleccione la lista > Inicio > Ordenar > Párrafos, texto, ascendente).',
      { ubicacion: ubicacion(ctx, fuera[0]), ejemplos: fuera.slice(1, MAX_EJEMPLOS).map((p) => ubicacion(ctx, p)) })] : []));
  }

  // Citas en el texto
  const refIdx = ctx.refs?.titulo.parrafo.idx ?? ctx.doc.parrafos.length;
  const anexIdx = principal(ctx, 'anexos')?.titulo.parrafo.idx ?? Infinity;
  const textoPs = ctx.doc.parrafos.filter((q) => q.idx >= ctx.est.finPortada && q.idx < refIdx && q.idx < anexIdx && !q.enTabla);
  const todas = citasDeParrafos(textoPs);
  const dist = distintas(todas);
  // Siglas declaradas en una cita: «(Instituto Nacional de Investigaciones Agropecuarias [INIAP], 2015)» permite luego «(INIAP, 2015)»
  const declaradas = new Map<string, string>();
  for (const c of todas) {
    const m = /^(.+?)\s*\[([^\]]+)\]/.exec(c.original.replace(/^\(|\)$/g, ''));
    if (m) declaradas.set(normalizar(m[2]).trim(), normalizar(m[1]).trim());
  }
  const coincide = (c: Cita, e: EntradaRef): boolean => {
    if (citaCoincide(c, e)) return true;
    const nombre = declaradas.get(c.sigla ?? c.clave) ?? declaradas.get(c.clave);
    return !!nombre && citaCoincide({ ...c, clave: nombre, sigla: undefined, otros: undefined }, e);
  };

  if (!sinLista) {
    const huerfanas = dist.filter((c) => !entradas.some((x) => coincide(c, x.e)));
    res.push(verificacion('citas.sin_referencia', CAT, 'Toda cita del texto tiene su referencia', norma, huerfanas.length ? [hallazgo('citas.sin_referencia', 'importante',
      `${huerfanas.length} cita(s) del texto no aparecen en la lista de referencias: ${huerfanas.slice(0, 8).map((c) => `(${c.original})`).join(', ')}.`, norma,
      'Agregue la referencia completa a la lista o corrija el apellido/año de la cita si hay un error de digitación.',
      { ubicacion: (() => { const q = textoPs.find((t) => t.texto.includes(huerfanas[0].original)); return q ? ubicacion(ctx, q) : undefined; })() })] : [], { detalle: `${dist.length} citas distintas` }));

    const sinCita = entradas.filter((x) => !dist.some((c) => coincide(c, x.e)));
    res.push(verificacion('citas.sin_cita', CAT, 'Toda referencia está citada en el texto', norma, sinCita.length ? [hallazgo('citas.sin_cita', 'importante',
      `${sinCita.length} referencia(s) de la lista no se citan en el texto (p. ej. «${sinCita[0].e.texto.slice(0, 50)}…»). Solo deben incluirse las referencias citadas.`, norma,
      'Cite cada referencia en el texto (Autor, año) o elimínela de la lista. Si se cita pero aparece aquí, revise que el apellido y el año coincidan exactamente.',
      { ubicacion: ubicacion(ctx, sinCita[0].p), ejemplos: sinCita.slice(1, MAX_EJEMPLOS).map((x) => ubicacion(ctx, x.p)) })] : []));
  }

  // Citas por sección
  for (const regla of ctx.perfil.citas ?? []) {
    const enc = principal(ctx, regla.seccion);
    const nombre = ctx.perfil.secciones.find((s) => s.id === regla.seccion)?.nombre ?? regla.seccion;
    const id = `citas.${regla.seccion}`;
    const t = `«${nombre}» con al menos ${regla.minDistintas} citas distintas`;
    if (!enc) { res.push(verificacion(id, CAT, t, norma, [], { noEvaluable: true, detalle: 'La sección no se encontró.' })); if (regla.minUltimos5) res.push(verificacion(`${id}_recientes5`, CAT, `«${nombre}» con al menos ${regla.minUltimos5} citas de los últimos 5 años`, norma, [], { noEvaluable: true })); continue; }
    const d = distintas(citasDeParrafos(enc.contenido.filter((q) => !q.enTabla)));
    res.push(verificacion(id, CAT, t, norma, d.length < regla.minDistintas ? [hallazgo(id, 'importante',
      `La sección «${nombre}» tiene ${d.length} cita(s) distintas y se exigen al menos ${regla.minDistintas}.`, norma,
      'Respalde las afirmaciones de la sección con más fuentes distintas, citadas en formato APA (Autor, año).', { ubicacion: ubicacion(ctx, enc.titulo.parrafo) })] : [], { detalle: `${d.length} citas distintas` }));
    if (regla.minUltimos5) {
      const lim = ctx.anioActual - 5;
      const rec = d.filter((c) => { const a = numAnio(c.anio); return a !== null && a >= lim; }).length;
      res.push(verificacion(`${id}_recientes5`, CAT, `«${nombre}» con al menos ${regla.minUltimos5} citas de los últimos 5 años (desde ${lim})`, norma, rec < regla.minUltimos5 ? [hallazgo(`${id}_recientes5`, 'importante',
        `La sección «${nombre}» cita ${rec} fuente(s) de los últimos 5 años (${lim}–${ctx.anioActual}) y se exigen al menos ${regla.minUltimos5}.`, norma,
        'Incorpore en esta sección investigaciones publicadas en los últimos cinco años.', { ubicacion: ubicacion(ctx, enc.titulo.parrafo) })] : [], { detalle: `${rec} citas recientes` }));
    }
  }
  return res;
}
