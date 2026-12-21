# TitulaFIAG · Comisión

Herramienta de apoyo para la **Comisión de Titulación** de la Facultad de Ingenierías Agroambientales (FIAG) de la Universidad Técnica de Manabí (UTM). Es una versión aparte de [TitulaFIAG](https://github.com/CarlosSalasMacias/TitulaFIAG), la herramienta de los estudiantes.

## Qué hace

1. **Documento corregido** (`.docx`): la versión que el estudiante entregó después de las observaciones.
2. **Observaciones de los revisores**, en cualquier combinación:
   - comentarios y control de cambios dentro de un `.docx` (el corregido o el que devolvió el revisor), con las respuestas del estudiante a los comentarios;
   - un informe aparte en `.docx`, `.pdf` (con texto seleccionable) o `.txt`;
   - texto pegado de un correo.
   La herramienta propone qué autores son revisores y cuáles son el estudiante; la comisión puede corregirlo y desmarcar observaciones que no correspondan.
3. **Verificación**:
   - Cambios propuestos con control de cambios: se comprueba sin IA si el texto propuesto está en el documento, si el párrafo sigue igual o si el cambio quedó pendiente sin aceptar.
   - Comentarios e informes: con una clave de **Google Gemini** (Google AI Studio), la IA propone *atendida*, *parcialmente atendida*, *no atendida* o *no verificable*, con la cita del documento y una justificación. Se avisa si la cita no aparece literalmente en el documento. Sin clave, se muestra el pasaje relacionado y el veredicto queda pendiente.
   - Revisión de formato del documento corregido con las mismas reglas de TitulaFIAG (Instructivo FIAG, abril 2026).
4. La comisión revisa, cambia los veredictos si hace falta, agrega notas y descarga el informe en PDF.

## IA y privacidad

- Cada usuario ingresa su propia clave de Gemini. Se obtiene gratis en <https://aistudio.google.com/apikey> (la página incluye una guía paso a paso). La clave se guarda solo en el navegador (opcional) y va directamente a Google; no hay servidor.
- Sin facturación activada, la clave usa el nivel gratuito (sin costo, con límites por minuto y por día que se ven en AI Studio). En ese nivel **Google puede usar el contenido enviado para mejorar sus productos**; la página lo advierte. Sin clave, nada sale del navegador.
- El modelo se elige de la lista que devuelve Google para la clave; por defecto `gemini-3.5-flash`.

## Desarrollo

```bash
npm install
npm run dev      # servidor local
npm test         # genera los .docx de prueba (tests/fixtures) y ejecuta Vitest
npm run build    # comprueba tipos y construye dist/
```

Estructura: `src/comision` (comentarios y control de cambios, división de informes, cliente Gemini, evaluación e informe de la comisión), `src/lector` (lee el .docx), `src/clasificador`, `src/reglas`, `src/informe`, `src/ui`, `perfiles/` (un JSON por perfil), `tests/` (pruebas y generador de .docx sintéticos con la librería `docx`).

## Publicar en GitHub Pages

En el repositorio: **Settings → Pages → Source: GitHub Actions**. El flujo `.github/workflows/deploy.yml` ejecuta las pruebas, construye y publica en cada push a `main` (el sitio queda en `https://<usuario>.github.io/titulaFIAG_Comision/`; la base está configurada en `vite.config.ts`).

## Actualizar las reglas cuando cambie el instructivo

- Umbrales, márgenes, fuentes, secciones obligatorias, rangos de páginas y mínimos de referencias/citas están en `perfiles/*.json`. Edite el valor y la cita de la norma (`normas`).
- Sinónimos de títulos de sección: `perfiles/_sinonimos.json`.
- Constantes globales (caracteres por página, tolerancias): `src/config.ts`.
- Reglas nuevas: agregue una función en `src/reglas/` que devuelva `Verificacion` y regístrela en `src/reglas/index.ts`; añada una variante en `tests/generador/generar.ts` y su caso en `tests/reglas.test.ts`.

## Limitaciones

- Las páginas por sección y el total son **estimados** (≈ 2 400 caracteres por página) salvo que el archivo traiga el conteo de Word (`docProps/app.xml`); los `.docx` exportados desde Google Docs u otros programas pueden no traerlo.
- Los títulos se detectan por estilo, esquema o negrita; las secciones se reconocen por coincidencia aproximada de nombres. Documentos con estructura muy atípica pueden dar falsos avisos.
- El interlineado «exacto» (p. ej. 18 pt) se reporta como distinto de 1,5 líneas.
- La verificación de revistas potenciales y de formato APA es heurística y básica.
- No se verifica: numeración de Anexos, contenido de portada distinto de título/leyenda/modalidad, plagio, ortografía ni calidad científica. Para el informe final de artículo solo se revisan las páginas preliminares.
- Los veredictos de la IA son una propuesta: la decisión es de la Comisión de Titulación.
- Las observaciones sobre formato visual, figuras o imágenes no se pueden verificar con el texto.
- Los PDF escaneados (sin texto) no se pueden leer: pegue las observaciones como texto.
