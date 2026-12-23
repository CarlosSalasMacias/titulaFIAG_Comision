import { clasificar } from '../clasificador';
import { leerAnotaciones } from '../comision/anotaciones';
import { evaluarConIA, extraerObservacionesIA } from '../comision/evaluacion-ia';
import { evaluarLocal } from '../comision/evaluacion-local';
import { renderInformeComision } from '../comision/informe';
import { autoresDe, cambiosDelEstudiante, construirObservaciones, type AutorInfo } from '../comision/observaciones';
import { dividirEnObservaciones } from '../comision/texto';
import type { Evaluacion, Fuente, Observacion } from '../comision/tipos';
import { renderInforme } from '../informe/render';
import { leerDocx } from '../lector/docx';
import type { Documento } from '../lector/tipos';
import { obtenerPerfil, PERFILES } from '../perfiles';
import { revisar } from '../reglas';
import { tarjetaClaveIA } from './clave-ia';
import { h } from './dom';

const MAX_MB = 25;
const NOMBRE_TIPO = { anteproyecto: 'Anteproyecto', informe_final: 'Informe final' } as const;
const NOMBRE_MOD = { proyecto: 'Proyecto de Investigación', articulo: 'Artículo Académico-científico' } as const;
const ACEPTA_DOCX = '.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document';

interface Corregido { doc: Documento; fuente: Fuente; parrafos: string[] }

export function iniciarApp(raiz: HTMLElement): void {
  const ia = tarjetaClaveIA();
  let corregido: Corregido | null = null;
  const fuentesRev: Fuente[] = [];
  let autores: AutorInfo[] = [];
  const revisores = new Set<string>();
  const segmentacionIA = new Map<string, string[]>();
  let observaciones: Observacion[] = [];
  let contador = 0;
  const nuevoId = (): string => `F${++contador}`;

  // ---------- 2. Documento corregido ----------
  const estadoDoc = h('p', { class: 'estado', role: 'status', 'aria-live': 'polite' });
  const infoDoc = h('div', {});
  const inputDoc = h('input', { type: 'file', id: 'archivo-corregido', accept: ACEPTA_DOCX, class: 'archivo-input' });
  const zonaDoc = h('label', { for: 'archivo-corregido', class: 'dropzone' },
    h('strong', {}, 'Seleccione el documento corregido (.docx)'),
    h('span', {}, 'o arrástrelo y suéltelo aquí'),
    h('span', { class: 'nota' }, 'Es la versión que el estudiante entregó después de las observaciones.'));
  const selTipo = h('select', { id: 'sel-tipo' }, h('option', { value: '' }, '— Seleccione —'),
    ...(Object.keys(NOMBRE_TIPO) as (keyof typeof NOMBRE_TIPO)[]).map((k) => h('option', { value: k }, NOMBRE_TIPO[k])));
  const selMod = h('select', { id: 'sel-mod' }, h('option', { value: '' }, '— Seleccione —'),
    ...(Object.keys(NOMBRE_MOD) as (keyof typeof NOMBRE_MOD)[]).map((k) => h('option', { value: k }, NOMBRE_MOD[k])));

  async function cargarCorregido(file: File): Promise<void> {
    infoDoc.replaceChildren();
    corregido = null;
    if (!/\.docx$/i.test(file.name)) { error(estadoDoc, 'El documento corregido debe ser un archivo .docx. Si es .doc, ábralo en Word y guárdelo como .docx.'); return; }
    if (file.size > MAX_MB * 1024 * 1024) { error(estadoDoc, `El archivo supera los ${MAX_MB} MB.`); return; }
    info(estadoDoc, 'Leyendo el documento en su navegador…');
    try {
      const buf = await file.arrayBuffer();
      const [doc, anot] = await Promise.all([leerDocx(buf, file.name), leerAnotaciones(buf)]);
      corregido = { doc, parrafos: anot.parrafosAceptados, fuente: { id: nuevoId(), nombre: file.name, tipo: 'docx', rol: 'corregido', anotaciones: anot } };
      const c = clasificar(doc);
      selTipo.value = c.tipo ?? '';
      selMod.value = c.modalidad ?? '';
      info(estadoDoc, `✔ ${file.name}`);
      const raices = anot.comentarios.filter((x) => !x.padre).length;
      infoDoc.replaceChildren(
        h('p', { class: 'nota' }, `Tipo detectado por la portada: ${c.tipo ? NOMBRE_TIPO[c.tipo] : 'no identificado'} · ${c.modalidad ? NOMBRE_MOD[c.modalidad] : 'modalidad no identificada'}. Corrija si no es correcto (se usa para la revisión de formato).`),
        h('div', { class: 'campos' }, h('label', { for: 'sel-tipo' }, 'Tipo de documento'), selTipo, h('label', { for: 'sel-mod' }, 'Modalidad'), selMod),
        raices || anot.cambios.length
          ? h('p', { class: 'aviso' }, `Este documento todavía contiene ${raices} comentario(s) y ${anot.cambios.length} párrafo(s) con control de cambios sin aceptar. Se tomarán como observaciones o como cambios del estudiante según el autor (paso 3). Para verificar, se usa el texto con los cambios aceptados.`)
          : '');
      actualizarObservaciones();
    } catch (e) {
      error(estadoDoc, `No se pudo leer el archivo: ${(e as Error).message}. Verifique que no esté dañado ni protegido con contraseña.`);
    }
  }
  conectarZona(inputDoc, zonaDoc, (fs) => { if (fs[0]) void cargarCorregido(fs[0]); });

  // ---------- 3. Observaciones de los revisores ----------
  const estadoRev = h('p', { class: 'estado', role: 'status', 'aria-live': 'polite' });
  const listaFuentes = h('ul', { class: 'lista-fuentes' });
  const inputRev = h('input', { type: 'file', id: 'archivo-rev', multiple: true, accept: `${ACEPTA_DOCX},.pdf,application/pdf,.txt,text/plain`, class: 'archivo-input' });
  const zonaRev = h('label', { for: 'archivo-rev', class: 'dropzone' },
    h('strong', {}, 'Agregue los archivos de los revisores (.docx, .pdf o .txt)'),
    h('span', {}, 'puede seleccionar varios a la vez o arrastrarlos aquí'),
    h('span', { class: 'nota' }, 'Por ejemplo: el documento que devolvió el revisor con comentarios o control de cambios, o su informe de observaciones.'));
  const textoPegado = h('textarea', { id: 'texto-pegado', rows: '6', class: 'campo-texto', placeholder: 'Pegue aquí las observaciones que llegaron en el cuerpo de un correo…' });
  const nombreRevisor = h('input', { type: 'text', id: 'nombre-revisor', class: 'campo-texto', placeholder: 'Ej.: Revisor 1 o el nombre del docente' });
  const btnPegar = h('button', { type: 'button' }, 'Agregar texto pegado');

  async function agregarArchivoRevisor(file: File): Promise<void> {
    if (file.size > MAX_MB * 1024 * 1024) { error(estadoRev, `${file.name} supera los ${MAX_MB} MB.`); return; }
    info(estadoRev, `Leyendo ${file.name}…`);
    try {
      const buf = await file.arrayBuffer();
      let fuente: Fuente;
      if (/\.docx$/i.test(file.name)) {
        const anot = await leerAnotaciones(buf);
        const tieneAnot = anot.comentarios.length > 0 || anot.cambios.length > 0;
        fuente = { id: nuevoId(), nombre: file.name, tipo: 'docx', rol: 'revisor', anotaciones: anot };
        if (!tieneAnot) {
          // informe aparte en Word: se toma su texto (con viñetas/numeración)
          const d = await leerDocx(buf, file.name);
          fuente.textoInforme = d.parrafos.map((p) => (p.numerado ? `- ${p.texto}` : p.texto)).join('\n');
          fuente.anotaciones = undefined;
        }
      } else if (/\.pdf$/i.test(file.name)) {
        const { textoDePdf } = await import('../comision/pdf');
        fuente = { id: nuevoId(), nombre: file.name, tipo: 'pdf', rol: 'revisor', textoInforme: await textoDePdf(buf) };
      } else if (/\.txt$/i.test(file.name)) {
        fuente = { id: nuevoId(), nombre: file.name, tipo: 'texto', rol: 'revisor', textoInforme: new TextDecoder().decode(buf) };
      } else {
        error(estadoRev, `${file.name}: formato no admitido. Use .docx, .pdf o .txt (o pegue el texto).`);
        return;
      }
      fuentesRev.push(fuente);
      info(estadoRev, `✔ ${file.name} agregado.`);
      actualizarObservaciones();
    } catch (e) {
      error(estadoRev, `No se pudo leer ${file.name}: ${(e as Error).message}`);
    }
  }
  conectarZona(inputRev, zonaRev, (fs) => { void (async () => { for (const f of fs) await agregarArchivoRevisor(f); })(); });
  btnPegar.addEventListener('click', () => {
    const t = textoPegado.value.trim();
    if (!t) { error(estadoRev, 'El recuadro de texto está vacío.'); return; }
    const revisor = nombreRevisor.value.trim() || undefined;
    fuentesRev.push({ id: nuevoId(), nombre: `Texto pegado${revisor ? ` (${revisor})` : ''}`, tipo: 'texto', rol: 'revisor', textoInforme: t, revisor });
    textoPegado.value = '';
    info(estadoRev, '✔ Texto agregado.');
    actualizarObservaciones();
  });

  function pintarFuentes(): void {
    listaFuentes.replaceChildren(...fuentesRev.map((f) => {
      const a = f.anotaciones;
      const desc = a ? `${a.comentarios.filter((c) => !c.padre).length} comentario(s), ${a.cambios.length} párrafo(s) con control de cambios`
        : f.tipo === 'pdf' ? 'informe en PDF' : f.tipo === 'docx' ? 'informe en Word' : 'texto';
      const quitar = h('button', { type: 'button', class: 'enlace', 'aria-label': `Quitar ${f.nombre}` }, 'Quitar');
      quitar.addEventListener('click', () => { fuentesRev.splice(fuentesRev.indexOf(f), 1); segmentacionIA.delete(f.id); actualizarObservaciones(); });
      return h('li', {}, h('strong', {}, f.nombre), ` — ${desc} `, quitar);
    }));
  }

  // ---------- 4. Observaciones encontradas ----------
  const zonaAutores = h('div', {});
  const listaObs = h('div', { class: 'lista-obs' });
  const resumenObs = h('p', { class: 'nota' });
  const estadoObs = h('p', { class: 'estado', role: 'status', 'aria-live': 'polite' });
  const btnIAExtraer = h('button', { type: 'button', hidden: true }, 'Separar los informes con IA');

  const todasFuentes = (): Fuente[] => [...(corregido ? [corregido.fuente] : []), ...fuentesRev];

  function actualizarObservaciones(): void {
    pintarFuentes();
    const fs = todasFuentes();
    const nuevos = autoresDe(fs);
    for (const a of nuevos) if (!autores.some((x) => x.nombre === a.nombre) && a.esRevisor) revisores.add(a.nombre);
    for (const r of [...revisores]) if (!nuevos.some((a) => a.nombre === r)) revisores.delete(r);
    autores = nuevos;
    const previos = new Map(observaciones.map((o) => [`${o.fuente}|${o.texto}`, o.incluir]));
    observaciones = construirObservaciones(fs, revisores, (t, f) => segmentacionIA.get(f.id) ?? dividirEnObservaciones(t));
    for (const o of observaciones) { const p = previos.get(`${o.fuente}|${o.texto}`); if (p !== undefined) o.incluir = p; }
    pintarAutores();
    pintarObservaciones();
    const hayInformes = fuentesRev.some((f) => f.textoInforme && !segmentacionIA.has(f.id));
    btnIAExtraer.hidden = !hayInformes;
  }

  function pintarAutores(): void {
    if (!autores.length) { zonaAutores.replaceChildren(); return; }
    zonaAutores.replaceChildren(
      h('fieldset', { class: 'autores' },
        h('legend', {}, '¿Quiénes son revisores?'),
        h('p', { class: 'nota' }, 'Los comentarios y cambios de los revisores se toman como observaciones. Los del estudiante (por ejemplo, sus respuestas o los cambios que dejó marcados) se usan como evidencia. Corrija si hace falta.'),
        ...autores.map((a) => {
          const cb = h('input', { type: 'checkbox' });
          cb.checked = revisores.has(a.nombre);
          cb.addEventListener('change', () => { if (cb.checked) revisores.add(a.nombre); else revisores.delete(a.nombre); actualizarObservaciones(); });
          const det = [a.comentarios ? `${a.comentarios} comentario(s)` : '', a.respuestas ? `${a.respuestas} respuesta(s)` : '', a.cambios ? `${a.cambios} párrafo(s) con cambios` : ''].filter(Boolean).join(', ');
          return h('label', { class: 'casilla' }, cb, ` ${a.nombre} `, h('span', { class: 'nota' }, `(${det})`));
        })));
  }

  function pintarObservaciones(): void {
    const sel = observaciones.filter((o) => o.incluir).length;
    resumenObs.textContent = observaciones.length
      ? `${observaciones.length} observación(es) encontradas; ${sel} seleccionada(s) para verificar. Desmarque las que no correspondan (saludos, comentarios generales, duplicados).`
      : 'Todavía no hay observaciones. Agregue el documento corregido y los archivos o el texto de los revisores.';
    listaObs.replaceChildren(...observaciones.map((o, i) => {
      const cb = h('input', { type: 'checkbox', id: `obs-${o.id}` });
      cb.checked = o.incluir;
      cb.addEventListener('change', () => { o.incluir = cb.checked; resumenObs.textContent = `${observaciones.length} observación(es) encontradas; ${observaciones.filter((x) => x.incluir).length} seleccionada(s) para verificar.`; });
      const origen = { comentario: 'Comentario', cambio: 'Control de cambios', informe: 'Informe' }[o.origen];
      return h('div', { class: 'obs-item' }, cb,
        h('label', { for: `obs-${o.id}` }, h('span', { class: 'etiqueta' }, `${i + 1}. ${origen}`), h('span', { class: 'nota' }, ` ${[o.autor, o.fuente].filter(Boolean).join(' · ')}`), h('br', {}), o.texto.length > 400 ? `${o.texto.slice(0, 400)}…` : o.texto));
    }));
  }

  btnIAExtraer.addEventListener('click', () => { void separarConIA(); });
  async function separarConIA(): Promise<boolean> {
    const cfg = ia.obtener();
    if (!cfg) { error(estadoObs, 'Para separar con IA, primero ingrese y pruebe su clave en el paso 1.'); return false; }
    try {
      for (const f of fuentesRev) {
        if (!f.textoInforme || segmentacionIA.has(f.id)) continue;
        info(estadoObs, `Separando las observaciones de ${f.nombre} con IA…`);
        const r = await extraerObservacionesIA(cfg.clave, cfg.modelos, f.textoInforme, avisosEspera(estadoObs));
        segmentacionIA.set(f.id, r.map((x) => (x.ubicacion && !x.texto.includes(x.ubicacion) ? `${x.texto} (${x.ubicacion})` : x.texto)));
      }
      info(estadoObs, '✔ Informes separados con IA. Revise la lista.');
      actualizarObservaciones();
      return true;
    } catch (e) {
      error(estadoObs, `${(e as Error).message} Se mantiene la separación automática sin IA.`);
      return false;
    }
  }

  // ---------- 5. Verificar ----------
  const zonaInforme = h('div', { id: 'zona-informe' });
  const estadoVer = h('p', { class: 'estado', role: 'status', 'aria-live': 'polite' });
  const btnVerificar = h('button', { type: 'button', class: 'primario' }, 'Verificar observaciones y formato');
  btnVerificar.addEventListener('click', () => { void verificar(); });

  async function verificar(): Promise<void> {
    if (!corregido) { error(estadoVer, 'Falta el documento corregido (paso 2).'); return; }
    const c = corregido;
    const elegidas = observaciones.filter((o) => o.incluir);
    const cfg = ia.obtener();
    btnVerificar.disabled = true;
    zonaInforme.replaceChildren();
    const avisos: string[] = [];
    try {
      const evals = new Map<string, Evaluacion>();
      const paraIA: Observacion[] = [];
      for (const o of elegidas) {
        const local = evaluarLocal(o, c.parrafos);
        // los cambios con control de cambios se resuelven sin IA cuando la comprobación es concluyente
        const concluyente = o.origen === 'cambio' && (o.pendienteEnCorregido || local.veredicto === 'atendida' || local.veredicto === 'no_atendida');
        evals.set(o.id, local);
        if (cfg && !concluyente) paraIA.push(o);
      }
      let modelosUsados: string[] = [];
      if (cfg && paraIA.length) {
        const r = await evaluarConIA(cfg.clave, cfg.modelos, paraIA, c.parrafos, cambiosDelEstudiante(todasFuentes(), revisores),
          (n, t, m) => info(estadoVer, `Consultando a Gemini (${m}): ${n} de ${t} observaciones…`),
          avisosEspera(estadoVer));
        for (const e of r.evaluaciones) evals.set(e.id, e);
        modelosUsados = r.modelosUsados;
        if (r.modelosUsados.length && r.modelosUsados[0] !== cfg.modelo) avisos.push(`El modelo elegido (${cfg.modelo}) no respondió; se usó ${r.modelosUsados.join(' y ')}.`);
        if (r.fallo) avisos.push(`Gemini no respondió después de reintentar con ${cfg.modelos.join(', ')} (motivo: ${r.fallo.split('. ')[0].replace(/\.$/, '')}). ${r.sinEvaluar} observación(es) quedaron «Pendiente de decisión»: decida con el texto del documento o vuelva a verificar más tarde. Las comprobaciones sin IA y la revisión de formato sí están completas.`);
        if (r.truncado) avisos.push('El documento es muy extenso: a Gemini se le envió solo la primera parte (≈ 700 000 caracteres). Las observaciones sobre el final pueden figurar como no atendidas.');
      } else if (!cfg && elegidas.length) {
        avisos.push('Sin clave de IA, las observaciones de comentarios e informes quedan «Pendiente de decisión», con el pasaje del documento más relacionado como ayuda.');
      }
      const informeObs = renderInformeComision({
        archivoCorregido: c.fuente.nombre,
        fuentes: todasFuentes().filter((f) => f.rol === 'revisor' || (f.anotaciones?.comentarios.length ?? 0) > 0 || (f.anotaciones?.cambios.length ?? 0) > 0).map((f) => f.nombre),
        observaciones: elegidas, evaluaciones: evals, modelo: modelosUsados.length ? modelosUsados.join(' y ') : null, avisos,
      });
      const formato = selTipo.value && selMod.value
        ? renderInforme(revisar(c.doc, obtenerPerfil(selTipo.value as 'anteproyecto' | 'informe_final', selMod.value as 'proyecto' | 'articulo')), c.fuente.nombre)
        : h('p', { class: 'aviso' }, 'No se revisó el formato: elija el tipo de documento y la modalidad en el paso 2.');
      zonaInforme.replaceChildren(
        h('div', { class: 'acciones no-print' },
          h('button', { type: 'button', class: 'primario', onclick: () => imprimir(c.fuente.nombre) }, 'Descargar informe en PDF'),
          h('span', { class: 'nota' }, 'Antes, revise y ajuste los veredictos. Se abrirá el cuadro de impresión: elija «Guardar como PDF».')),
        informeObs,
        h('div', { class: 'separador-informes' }, h('h2', { class: 'titulo-formato' }, 'Revisión de formato del documento corregido')),
        formato);
      info(estadoVer, '✔ Listo. El informe está abajo.');
      zonaInforme.scrollIntoView({ behavior: 'smooth' });
    } catch (e) {
      error(estadoVer, `${(e as Error).message} Puede intentar de nuevo, elegir otro modelo o verificar sin IA (borre la clave).`);
    } finally {
      btnVerificar.disabled = false;
    }
  }

  raiz.replaceChildren(
    h('header', { class: 'cabecera no-print' },
      h('h1', {}, 'TitulaFIAG · Comisión'),
      h('p', { class: 'sub' }, 'Verificación de observaciones de los revisores y del formato · Comisión de Titulación, Facultad de Ingenierías Agroambientales, UTM')),
    h('main', {},
      ia.elemento,
      h('section', { class: 'tarjeta no-print', 'aria-labelledby': 'tit-doc' },
        h('h2', { id: 'tit-doc' }, '2. Documento corregido'),
        h('p', { class: 'privacidad' }, '🔒 Los archivos se leen dentro de su navegador; esta página no tiene servidor. Solo si usa la IA, el texto se envía a Google Gemini.'),
        inputDoc, zonaDoc, estadoDoc, infoDoc),
      h('section', { class: 'tarjeta no-print', 'aria-labelledby': 'tit-rev' },
        h('h2', { id: 'tit-rev' }, '3. Observaciones de los revisores'),
        h('p', {}, 'Puede combinar varias formas. Si los comentarios y el control de cambios de los revisores siguen dentro del documento corregido, ya se tomaron de ahí.'),
        inputRev, zonaRev,
        h('div', { class: 'pegar' },
          h('label', { for: 'texto-pegado' }, 'O pegue el texto de un correo'), textoPegado,
          h('div', { class: 'campos' }, h('label', { for: 'nombre-revisor' }, 'Revisor (opcional)'), nombreRevisor),
          btnPegar),
        estadoRev, listaFuentes),
      h('section', { class: 'tarjeta no-print', 'aria-labelledby': 'tit-obs' },
        h('h2', { id: 'tit-obs' }, '4. Observaciones encontradas'),
        zonaAutores, resumenObs,
        h('div', { class: 'acciones' }, btnIAExtraer,
          h('span', { class: 'nota' }, 'Los informes en texto se separan en observaciones de forma automática; con IA la separación es más precisa.')),
        estadoObs, listaObs),
      h('section', { class: 'tarjeta no-print', 'aria-labelledby': 'tit-ver' },
        h('h2', { id: 'tit-ver' }, '5. Verificar'),
        h('p', {}, 'Se compara cada observación seleccionada con el documento corregido y se revisa el formato con las reglas del Instructivo de Titulación FIAG.'),
        btnVerificar, estadoVer),
      zonaInforme,
      h('footer', { class: 'pie no-print' },
        h('p', {}, `Formato según el Instructivo de Titulación FIAG (abril 2026) y el Reglamento de Titulación UTM. Perfiles: ${PERFILES.map((p) => p.nombre).join('; ')}.`),
        h('p', {}, 'Herramienta de apoyo para la Comisión de Titulación: la decisión final es de la comisión.'))));
  actualizarObservaciones();
}

function imprimir(nombre: string): void {
  const t = document.title;
  document.title = `Verificación de observaciones - ${nombre.replace(/\.docx$/i, '')}`;
  window.print();
  document.title = t;
}

/** Mensajes de espera mientras Gemini reintenta o cambia de modelo. */
function avisosEspera(el: HTMLElement): { alEsperar: (s: number, motivo: 'limite' | 'servidor') => void; alCambiarModelo: (de: string, a: string) => void } {
  return {
    alEsperar: (s, motivo) => info(el, motivo === 'limite'
      ? `Límite por minuto de Gemini alcanzado; reintentando en ${s} s…`
      : `El servidor de Google no respondió; reintentando en ${s} s…`),
    alCambiarModelo: (de, a) => info(el, `El modelo ${de} no responde; probando con ${a}…`),
  };
}

function error(el: HTMLElement, msg: string): void { el.className = 'estado error'; el.textContent = msg; }
function info(el: HTMLElement, msg: string): void { el.className = 'estado'; el.textContent = msg; }

function conectarZona(input: HTMLInputElement, zona: HTMLElement, alElegir: (fs: File[]) => void): void {
  input.addEventListener('change', () => { const fs = [...(input.files ?? [])]; input.value = ''; if (fs.length) alElegir(fs); });
  for (const ev of ['dragenter', 'dragover']) zona.addEventListener(ev, (e) => { e.preventDefault(); zona.classList.add('arrastrando'); });
  for (const ev of ['dragleave', 'drop']) zona.addEventListener(ev, (e) => { e.preventDefault(); zona.classList.remove('arrastrando'); });
  zona.addEventListener('drop', (e) => { const fs = [...((e as DragEvent).dataTransfer?.files ?? [])]; if (fs.length) alElegir(fs); });
}
