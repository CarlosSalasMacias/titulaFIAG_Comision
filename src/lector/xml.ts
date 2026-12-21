/** Utilidades mínimas de DOM (solo childNodes/localName/getAttribute: funciona con DOMParser del navegador y con xmldom). */

export type Nodo = Element;

export function parsearXml(texto: string): Document {
  return new DOMParser().parseFromString(texto, 'application/xml');
}

export function hijos(el: Node | null | undefined, nombre?: string): Element[] {
  const res: Element[] = [];
  if (!el) return res;
  const cn = el.childNodes;
  for (let i = 0; i < cn.length; i++) {
    const n = cn[i];
    if (n.nodeType === 1) {
      const e = n as Element;
      if (!nombre || e.localName === nombre) res.push(e);
    }
  }
  return res;
}

export function hijo(el: Node | null | undefined, nombre: string): Element | null {
  if (!el) return null;
  const cn = el.childNodes;
  for (let i = 0; i < cn.length; i++) {
    const n = cn[i];
    if (n.nodeType === 1 && (n as Element).localName === nombre) return n as Element;
  }
  return null;
}

/** Atributo del espacio de nombres w: (w:val, w:ascii...). */
export function atrib(el: Element | null | undefined, nombre: string): string | null {
  if (!el) return null;
  const v = el.getAttribute('w:' + nombre);
  if (v !== null && v !== undefined && v !== '') return v;
  const v2 = el.getAttribute(nombre);
  return v2 !== null && v2 !== undefined && v2 !== '' ? v2 : null;
}

export function atribNum(el: Element | null | undefined, nombre: string): number | null {
  const v = atrib(el, nombre);
  if (v === null) return null;
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : null;
}

/** Propiedad booleana de Word: <w:b/> = true; w:val="0|false|off" = false. */
export function booleano(el: Element | null | undefined): boolean | undefined {
  if (!el) return undefined;
  const v = atrib(el, 'val');
  if (v === null) return true;
  return !(v === '0' || v === 'false' || v === 'off');
}

/** Descendientes (recursivo) con el nombre local dado. */
export function descendientes(el: Node, nombre: string, salida: Element[] = []): Element[] {
  const cn = el.childNodes;
  for (let i = 0; i < cn.length; i++) {
    const n = cn[i];
    if (n.nodeType === 1) {
      const e = n as Element;
      if (e.localName === nombre) salida.push(e);
      descendientes(e, nombre, salida);
    }
  }
  return salida;
}

export const TWIP_A_CM = 2.54 / 1440;
export const twipsACm = (t: number): number => t * TWIP_A_CM;
