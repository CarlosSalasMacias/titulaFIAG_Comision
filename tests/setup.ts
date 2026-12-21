// En Node no existe DOMParser: se usa @xmldom/xmldom (el lector solo emplea la API DOM básica).
import { DOMParser } from '@xmldom/xmldom';
(globalThis as unknown as { DOMParser: unknown }).DOMParser = DOMParser;
