# Exportar chats de Cursor a OpenWebUI

Aplicación web que reúne los Cloud Agents y Projects de tu cuenta de Cursor y guarda cada conversación en JSON listo para importar en OpenWebUI.

## Qué exporta

- Los agentes de [cursor.com/agents](https://cursor.com/agents), incluidos los archivados.
- Los Projects: el chat de tu coordinador y los agentes que lanzó.
- De cada chat: conversación, detalle, runs, uso de tokens y lista de artefactos. Los archivos de los artefactos son opcionales.
- Herramientas y razonamiento de los runs recientes. Cursor borra esos datos pasado un tiempo.

No incluye chats locales del IDE, sesiones del CLI ni agentes borrados.

## Cómo usarla

1. Crea una clave de usuario en Cursor Dashboard → API Keys. Las claves de equipo o de servicio no sirven.
2. Configúrala como `CLOUD_AGENTS_API_KEY` en el entorno de la app. No la subas al repositorio.
3. Pulsa **Cargar chats**, elige cuáles quieres y pulsa **Exportar**. Mantén la pestaña abierta.
4. Descarga el ZIP e importa `openwebui-import.json` en OpenWebUI: Settings → Data Controls → Import Chats.

Sin clave, la app funciona con chats de ejemplo.

## Contenido del ZIP

| Ruta | Contenido |
| --- | --- |
| `openwebui-import.json` | Todos los chats. Si pasan de 20 MB se reparten en `openwebui-import-01.json`, `-02.json`… |
| `por-project/` | Los mismos chats, separados por Project, y `sin-project.json` con el resto |
| `chats/` | Un archivo importable por chat |
| `cursor-original/` | Todo lo que devolvió Cursor para cada chat, sin convertir |
| `artefactos/` | Archivos de los artefactos, si los pediste |
| `manifest.json` | Resumen: qué se exportó, qué falta y por qué |

OpenWebUI duplica un chat cada vez que se importa, así que usa solo una de las tres primeras opciones.

La importación de OpenWebUI no crea carpetas. Para tener cada Project en la suya, crea la carpeta y arrastra encima su archivo de `por-project/`. Los chats archivados importados así aparecen sin archivar.

## Cómo se convierten los chats

- Cursor devuelve cada aviso de progreso como un mensaje suelto. En OpenWebUI, los mensajes seguidos del agente se unen en una sola respuesta. El original queda en `cursor-original/`.
- Cursor guarda como mensajes tuyos los avisos automáticos, por ejemplo los que mandan los agentes de un Project a su coordinador. En OpenWebUI aparecen plegados al principio de la respuesta del agente, no como mensajes tuyos.
- La mayoría de los mensajes de Cursor no trae fecha. Se toma de los runs cuando se puede saber a cuál corresponde cada mensaje. Si no, los mensajes conservan el orden con fechas aproximadas.
- El modelo aparece como `Cursor Cloud Agent`, porque la API no dice cuál se usó.
- La URL, los repositorios, las ramas y el uso de tokens van en `meta.cursor`. Las etiquetas son `cursor`, el nombre del Project y `cursor_incompleto` si falta la conversación.

## Límites de peticiones

Los límites de Cursor son por usuario y se comparten entre todas sus claves. La app:

- usa como mucho el 80 % del límite por minuto y por hora de cada endpoint;
- ante un `429`, espera lo que indica `Retry-After` y sigue sola, aunque sea casi una hora;
- reintenta los errores 5xx y los cortes de red hasta 5 veces;
- permite detener, continuar y reintentar solo lo que falta.

El servidor hace una sola llamada a Cursor por petición. Las esperas ocurren en el navegador, así que una exportación larga no choca con el tiempo máximo del servidor.

## Limitaciones de la API de Cursor

- La conversación solo está en `GET /v0/agents/{id}/conversation`. Si no está disponible, el chat se marca como incompleto y conserva la respuesta final de cada run.
- La documentación de ese endpoint dice que rechaza los agentes archivados. Si ocurre, la app ofrece desarchivarlos uno a uno, leerlos y volver a archivarlos. Nunca lo hace sin que lo pidas.
- Un Project devuelve como máximo los 1.000 agentes más recientes de tu coordinador.
- Cursor lista hasta 100 artefactos por agente.

## Acceso

La clave no sale del servidor. En la app publicada, solo la persona dueña de la clave puede usarla: se compara su sesión de Cursor con `GET /v1/me`. En local no hay esa comprobación, así que no expongas el servidor de desarrollo a otras personas.

## Desarrollo local

```bash
npm install
CLOUD_AGENTS_API_KEY=tu_clave npm run dev -- --hostname 127.0.0.1 --port 43147
```
