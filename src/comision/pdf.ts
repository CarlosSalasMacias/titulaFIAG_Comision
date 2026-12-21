/** Extrae el texto de un PDF en el navegador con pdf.js (se carga solo cuando hace falta). */
export async function textoDePdf(datos: ArrayBuffer): Promise<string> {
  const pdfjs = await import('pdfjs-dist');
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(datos) }).promise;
  const paginas: string[] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const pag = await pdf.getPage(i);
    const contenido = await pag.getTextContent();
    let t = '';
    for (const it of contenido.items) {
      if (!('str' in it)) continue;
      t += it.str;
      if (it.hasEOL) t += '\n';
    }
    paginas.push(t);
  }
  const texto = paginas.join('\n\n').trim();
  if (!texto) throw new Error('El PDF no contiene texto seleccionable (puede ser una imagen escaneada). Copie y pegue las observaciones como texto.');
  return texto;
}
