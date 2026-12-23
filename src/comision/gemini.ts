/** Cliente mínimo de la Gemini API (Google AI Studio) llamado directamente desde el navegador con la clave del usuario. */

const BASE = 'https://generativelanguage.googleapis.com/v1beta';
export const MODELO_PREDETERMINADO = 'gemini-3.5-flash';
/** Orden de preferencia si el predeterminado no está disponible para la clave. */
const PREFERIDOS = [MODELO_PREDETERMINADO, 'gemini-flash-latest', 'gemini-3-flash-preview', 'gemini-3.1-flash-lite', 'gemini-2.5-flash'];

export interface ModeloGemini { id: string; nombre: string }

export class ErrorGemini extends Error {
  constructor(mensaje: string, readonly estado: number, readonly reintentarEnS: number | null = null) { super(mensaje); }
}

type Fetch = typeof fetch;

function mensajeError(estado: number, cuerpo: unknown): string {
  const e = (cuerpo as { error?: { message?: string; status?: string; details?: { reason?: string }[] } })?.error;
  const razon = e?.details?.find((d) => d.reason)?.reason ?? e?.status ?? '';
  if (estado === 400 && /API_KEY_INVALID|API key not valid/i.test(`${razon} ${e?.message}`)) return 'La clave API no es válida. Cópiela de nuevo desde Google AI Studio.';
  if (estado === 403) return 'La clave no tiene permiso para usar la Gemini API (o la API no está habilitada en su proyecto de Google).';
  if (estado === 404) return 'El modelo elegido no está disponible para esta clave. Elija otro modelo de la lista.';
  if (estado === 429) return 'Se alcanzó el límite de uso del nivel gratuito de Gemini (por minuto o por día). Espere un momento e intente de nuevo, o pruebe otro modelo.';
  if (estado >= 500) return 'El servicio de Gemini no respondió correctamente (error del servidor de Google). Intente de nuevo en unos minutos.';
  return `Error de la Gemini API (${estado})${e?.message ? `: ${e.message}` : ''}`;
}

function segundosReintento(cuerpo: unknown): number | null {
  const det = (cuerpo as { error?: { details?: { retryDelay?: string }[] } })?.error?.details ?? [];
  for (const d of det) {
    const m = /^(\d+(?:\.\d+)?)s$/.exec(d.retryDelay ?? '');
    if (m) return Math.ceil(parseFloat(m[1]));
  }
  return null;
}

async function pedir(url: string, clave: string, init: RequestInit, f: Fetch): Promise<unknown> {
  let r: Response;
  try {
    r = await f(url, { ...init, headers: { 'Content-Type': 'application/json', 'x-goog-api-key': clave, ...(init.headers ?? {}) } });
  } catch {
    throw new ErrorGemini('No se pudo conectar con Google (revise su conexión a internet).', 0);
  }
  const cuerpo: unknown = await r.json().catch(() => null);
  if (!r.ok) throw new ErrorGemini(mensajeError(r.status, cuerpo), r.status, segundosReintento(cuerpo));
  return cuerpo;
}

/** Lista los modelos de texto que la clave puede usar (también sirve para validar la clave). */
export async function listarModelos(clave: string, f: Fetch = fetch): Promise<ModeloGemini[]> {
  const datos = await pedir(`${BASE}/models?pageSize=1000`, clave, { method: 'GET' }, f) as { models?: { name: string; displayName?: string; supportedGenerationMethods?: string[] }[] };
  const excluir = /image|tts|live|audio|embedding|robotics|computer-use|customtools|aqa|imagen|veo|lyria|gemma/i;
  const modelos = (datos.models ?? [])
    .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
    .map((m) => ({ id: m.name.replace(/^models\//, ''), nombre: m.displayName ?? m.name }))
    .filter((m) => /^gemini/i.test(m.id) && !excluir.test(m.id));
  const rango = (id: string): number => { const i = PREFERIDOS.indexOf(id); return i < 0 ? PREFERIDOS.length + (/pro/i.test(id) ? 1 : 0) : i; };
  return modelos.sort((a, b) => rango(a.id) - rango(b.id) || b.id.localeCompare(a.id));
}

export interface OpcionesGenerar {
  sistema: string;
  usuario: string;
  esquema: object;
  /** reintentos ante el límite por minuto (429) */
  reintentos?: number;
  /** esperas (s) antes de cada reintento ante errores del servidor de Google (5xx) o de conexión */
  esperasServidor?: number[];
  alEsperar?: (segundos: number, motivo: 'limite' | 'servidor') => void;
  f?: Fetch;
  esperar?: (ms: number) => Promise<void>;
}

/** Esperas (s) antes de reintentar cuando el servidor de Google falla (p. ej. 503 por modelo saturado). */
export const ESPERAS_SERVIDOR = [3, 8, 20];

/** Error del servidor de Google o de conexión: suele pasar solo. */
export const esTransitorio = (e: ErrorGemini): boolean => e.estado === 0 || e.estado >= 500;

/** Errores por los que conviene probar otro modelo (los de clave o permisos no se arreglan cambiando de modelo). */
export const convieneOtroModelo = (e: unknown): boolean =>
  e instanceof ErrorGemini && (esTransitorio(e) || e.estado === 429 || e.estado === 404 || e.estado === 200);

/**
 * Ejecuta `fn` con el primer modelo de la lista; si falla por un error que otro modelo podría evitar,
 * prueba el siguiente. Devuelve el resultado y el modelo que respondió.
 */
export async function conRespaldo<T>(
  modelos: string[], fn: (modelo: string) => Promise<T>, alCambiar?: (de: string, a: string, error: Error) => void,
): Promise<{ valor: T; modelo: string }> {
  let ultimo: unknown = null;
  for (let i = 0; i < modelos.length; i++) {
    try {
      return { valor: await fn(modelos[i]), modelo: modelos[i] };
    } catch (e) {
      ultimo = e;
      if (!convieneOtroModelo(e) || i === modelos.length - 1) throw e;
      alCambiar?.(modelos[i], modelos[i + 1], e as Error);
    }
  }
  throw ultimo;
}

/** Llama a generateContent pidiendo una respuesta JSON con el esquema dado. */
export async function generarJSON<T>(clave: string, modelo: string, o: OpcionesGenerar): Promise<T> {
  const f = o.f ?? fetch;
  const esperar = o.esperar ?? ((ms: number) => new Promise<void>((res) => setTimeout(res, ms)));
  const cuerpo = {
    systemInstruction: { parts: [{ text: o.sistema }] },
    contents: [{ role: 'user', parts: [{ text: o.usuario }] }],
    generationConfig: { responseMimeType: 'application/json', responseSchema: o.esquema },
  };
  let intentos = o.reintentos ?? 2;
  const esperasServidor = [...(o.esperasServidor ?? ESPERAS_SERVIDOR)];
  for (;;) {
    try {
      const datos = await pedir(`${BASE}/models/${encodeURIComponent(modelo)}:generateContent`, clave, { method: 'POST', body: JSON.stringify(cuerpo) }, f) as {
        candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
        promptFeedback?: { blockReason?: string };
      };
      if (datos.promptFeedback?.blockReason) throw new ErrorGemini(`Gemini rechazó la solicitud (${datos.promptFeedback.blockReason}).`, 200);
      const cand = datos.candidates?.[0];
      const texto = (cand?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? '').join('');
      if (cand?.finishReason === 'MAX_TOKENS') throw new ErrorGemini('La respuesta de Gemini quedó incompleta (demasiado larga).', 200);
      if (!texto) throw new ErrorGemini(`Gemini no devolvió respuesta${cand?.finishReason ? ` (${cand.finishReason})` : ''}.`, 200);
      try { return JSON.parse(texto) as T; } catch { throw new ErrorGemini('La respuesta de Gemini no tiene el formato esperado.', 200); }
    } catch (e) {
      if (e instanceof ErrorGemini && e.estado === 429 && intentos > 0) {
        intentos--;
        const s = Math.min(e.reintentarEnS ?? 30, 90);
        o.alEsperar?.(s, 'limite');
        await esperar(s * 1000);
        continue;
      }
      if (e instanceof ErrorGemini && esTransitorio(e) && esperasServidor.length) {
        const s = esperasServidor.shift()!;
        o.alEsperar?.(s, 'servidor');
        await esperar(s * 1000);
        continue;
      }
      throw e;
    }
  }
}
