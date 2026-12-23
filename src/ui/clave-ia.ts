import { ErrorGemini, listarModelos, MODELO_PREDETERMINADO } from '../comision/gemini';
import { h } from './dom';

const K_CLAVE = 'titulafiag-comision.gemini.clave';
const K_MODELO = 'titulafiag-comision.gemini.modelo';

export interface ConfigIA {
  /** clave y modelo si la IA está lista para usarse; null si no */
  /** `modelos`: el elegido primero y luego hasta dos alternativas por si falla */
  obtener(): { clave: string; modelo: string; modelos: string[] } | null;
  elemento: HTMLElement;
}

const leerLS = (k: string): string => { try { return localStorage.getItem(k) ?? ''; } catch { return ''; } };
const escribirLS = (k: string, v: string | null): void => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* navegación privada */ } };

/** Tarjeta para ingresar la clave de Gemini, con una guía sencilla para obtenerla en Google AI Studio. */
export function tarjetaClaveIA(): ConfigIA {
  const guardada = leerLS(K_CLAVE);
  let validada = false;
  let disponibles: string[] = [];
  const input = h('input', { type: 'password', id: 'clave-ia', autocomplete: 'off', spellcheck: 'false', placeholder: 'Pegue aquí su clave de Google AI Studio', class: 'campo-texto' });
  input.value = guardada;
  const recordar = h('input', { type: 'checkbox', id: 'recordar-clave' });
  recordar.checked = guardada !== '' || leerLS(K_CLAVE + '.recordar') !== 'no';
  const selModelo = h('select', { id: 'modelo-ia', disabled: true }, h('option', { value: '' }, 'Pruebe la clave para ver los modelos'));
  const estado = h('p', { class: 'estado', role: 'status', 'aria-live': 'polite' });
  const btnProbar = h('button', { type: 'button' }, 'Probar clave');
  const btnBorrar = h('button', { type: 'button' }, 'Borrar clave de este navegador');
  const mostrar = h('button', { type: 'button', class: 'enlace', 'aria-controls': 'clave-ia' }, 'Mostrar');

  mostrar.addEventListener('click', () => {
    input.type = input.type === 'password' ? 'text' : 'password';
    mostrar.textContent = input.type === 'password' ? 'Mostrar' : 'Ocultar';
  });

  const guardar = (): void => {
    escribirLS(K_CLAVE + '.recordar', recordar.checked ? 'si' : 'no');
    if (recordar.checked && input.value.trim()) escribirLS(K_CLAVE, input.value.trim());
    else escribirLS(K_CLAVE, null);
  };
  recordar.addEventListener('change', guardar);
  input.addEventListener('input', () => { validada = false; selModelo.disabled = true; estado.textContent = ''; estado.className = 'estado'; });
  selModelo.addEventListener('change', () => escribirLS(K_MODELO, selModelo.value));

  async function probar(silencioso = false): Promise<void> {
    const clave = input.value.trim();
    if (!clave) { if (!silencioso) { estado.className = 'estado error'; estado.textContent = 'Primero pegue su clave.'; } return; }
    estado.className = 'estado';
    estado.textContent = 'Comprobando la clave con Google…';
    try {
      const modelos = await listarModelos(clave);
      if (!modelos.length) throw new ErrorGemini('La clave funciona, pero no tiene modelos Gemini de texto disponibles.', 200);
      const previo = leerLS(K_MODELO);
      selModelo.replaceChildren(...modelos.map((m) => h('option', { value: m.id }, `${m.nombre} (${m.id})`)));
      selModelo.value = modelos.some((m) => m.id === previo) ? previo : modelos[0].id;
      disponibles = modelos.map((m) => m.id);
      selModelo.disabled = false;
      validada = true;
      guardar();
      estado.className = 'estado ok';
      estado.textContent = `✔ Clave válida. Modelo elegido: ${selModelo.value}. Puede cambiarlo en la lista.`;
    } catch (e) {
      validada = false;
      selModelo.disabled = true;
      estado.className = 'estado error';
      estado.textContent = (e as Error).message;
    }
  }
  btnProbar.addEventListener('click', () => void probar());
  btnBorrar.addEventListener('click', () => {
    input.value = ''; escribirLS(K_CLAVE, null); escribirLS(K_MODELO, null);
    validada = false; selModelo.disabled = true;
    selModelo.replaceChildren(h('option', { value: '' }, 'Pruebe la clave para ver los modelos'));
    estado.className = 'estado'; estado.textContent = 'La clave se borró de este navegador.';
  });
  if (guardada) void probar(true);

  const guia = h('details', { class: 'guia' },
    h('summary', {}, '¿Cómo consigo mi clave? (gratis, toma unos 2 minutos)'),
    h('ol', {},
      h('li', {}, 'Entre a ', h('a', { href: 'https://aistudio.google.com/apikey', target: '_blank', rel: 'noopener noreferrer' }, 'aistudio.google.com/apikey'), ' e inicie sesión con su cuenta de Google.'),
      h('li', {}, 'Si es la primera vez, acepte las condiciones de uso.'),
      h('li', {}, 'Pulse el botón «Create API key» (Crear clave de API). Si le pide elegir un proyecto, acepte el que aparece o cree uno nuevo.'),
      h('li', {}, 'Copie la clave que aparece (una cadena larga de letras y números).'),
      h('li', {}, 'Vuelva aquí, péguela en el recuadro y pulse «Probar clave». Si aparece la lista de modelos, ya está lista.')),
    h('p', {}, h('strong', {}, '¿Cuesta dinero? '), 'No, mientras no active la facturación en Google. Sin facturación, Google la deja en el nivel gratuito, con un límite de consultas por minuto y por día (puede verlo en AI Studio). Una revisión usa pocas consultas. Si alguna vez llega al límite, o si Google está saturado, la herramienta reintenta y prueba otro modelo; si aun así no responde, el informe sale igual con esas observaciones como «Pendiente de decisión».'),
    h('p', {}, h('strong', {}, '¿Dónde queda mi clave? '), 'Solo en este navegador (si marca «Recordar»). Esta página no tiene servidor: la clave va directamente de su navegador a Google. No comparta su clave con otras personas; si cree que alguien la vio, bórrela en AI Studio y cree otra.'));

  const elemento = h('section', { class: 'tarjeta no-print', 'aria-labelledby': 'tit-ia' },
    h('h2', { id: 'tit-ia' }, '1. Inteligencia artificial (opcional)'),
    h('p', {}, 'Con una clave gratuita de Google Gemini, la herramienta propone para cada observación si fue atendida, parcialmente atendida o no atendida, con la evidencia del documento. Sin clave, igual revisa el formato, lista las observaciones y comprueba los cambios hechos con control de cambios.'),
    guia,
    h('div', { class: 'campos' },
      h('label', { for: 'clave-ia' }, 'Clave de Gemini'),
      h('div', { class: 'fila' }, input, mostrar),
      h('span', {}), h('label', { class: 'casilla' }, recordar, ' Recordar la clave en este navegador'),
      h('label', { for: 'modelo-ia' }, 'Modelo'), selModelo),
    h('div', { class: 'acciones' }, btnProbar, btnBorrar),
    estado,
    h('p', { class: 'aviso' }, h('strong', {}, 'Importante sobre la privacidad: '), 'al usar la IA, el texto del documento y las observaciones se envían a Google. En el nivel gratuito, Google puede usar ese contenido para mejorar sus productos. Si el documento no debe salir de su computadora, no ingrese clave: la herramienta funcionará sin IA.'));

  return {
    elemento,
    obtener: () => {
      if (!validada || !input.value.trim() || !selModelo.value) return null;
      const modelo = selModelo.value || MODELO_PREDETERMINADO;
      // alternativas del nivel gratuito (sin modelos Pro), en el orden de preferencia de la lista
      const alternativas = disponibles.filter((m) => m !== modelo && !/pro/i.test(m)).slice(0, 2);
      return { clave: input.value.trim(), modelo, modelos: [modelo, ...alternativas] };
    },
  };
}
