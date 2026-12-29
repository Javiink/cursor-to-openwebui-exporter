# Exportar chats de Cursor a OpenWebUI

> [!CAUTION]
> ## Aviso: código vibecodeado, sin revisión humana
>
> **Este proyecto se ha escrito con un agente de programación (vibecoding). Ninguna persona ha revisado el código.**
>
> Úsalo bajo tu responsabilidad. Puede contener errores, fallos de seguridad o comportamientos no comprobados. Antes de darle una clave de Cursor o de usarlo con tus chats reales, lee el código. No lo expongas en un servidor público ni lo trates como software auditado.
>
> La clave de la API solo debe vivir en el entorno del servidor. No la subas al repositorio ni la pegues en el navegador.

Aplicación web que reúne los Cloud Agents y Projects de tu cuenta de Cursor y guarda cada conversación en JSON listo para importar en OpenWebUI.

## Qué exporta

- Los agentes de [cursor.com/agents](https://cursor.com/agents), incluidos los archivados.
- Los Projects: el chat de tu coordinador y los agentes que lanzó.
- De cada chat: conversación, detalle, runs, uso de tokens y lista de artefactos. Los archivos de los artefactos son opcionales y van solo en el ZIP.
- Herramientas y razonamiento de los runs recientes. Cursor borra esos datos pasado un tiempo. Van en el JSON original, no en OpenWebUI.

No incluye chats locales del IDE, sesiones del CLI ni agentes borrados.

La importación de OpenWebUI solo lee el JSON de los chats. Ese JSON lleva el texto de la conversación. Las imágenes, los vídeos y el resto de archivos de los artefactos no entran en el chat importado: si los pediste, están en la carpeta `artefactos/` del ZIP y hay que abrirlos desde ahí. Cursor solo lista lo que el agente guardó en su carpeta de artefactos, hasta 100 archivos por chat. Las imágenes que adjuntaste tú en el chat no las devuelve la API.

## Requisitos

- Node.js 20.9 o posterior.
- Una clave de usuario de Cursor, creada en Cursor Dashboard → API Keys. Las claves de equipo o de servicio no sirven.
- OpenWebUI, para importar el resultado. Lo comprobado en esta app es la versión 0.14.3.

## Cómo usarla

1. Arranca la app (ver [Desarrollo local](#desarrollo-local)) o ábrela donde la hayas publicado.
2. Configura la clave como `CLOUD_AGENTS_API_KEY` en el entorno del servidor. Sin esa variable, la app funciona con chats de ejemplo y no llama a Cursor.
3. Pulsa **Cargar chats**. Puedes buscar por nombre, id o Project, y marcar o desmarcar los chats visibles.
4. Elige las opciones de exportación:
   - **Guardar herramientas y razonamiento**: activada por defecto. Solo llega de los chats recientes. Ocupa sitio en el ZIP y no se ve en OpenWebUI.
   - **Descargar también los artefactos**: desactivada por defecto. Añade capturas, vídeos y otros archivos. El ZIP puede ocupar mucho.
5. Pulsa **Exportar** y mantén la pestaña abierta. Si cierras o recargas la página, la exportación se pierde. Si Cursor pide esperar, la app espera y sigue sola.
6. Cuando termine, pulsa **Descargar todo (ZIP)** o **Solo el JSON para importar**.

En la propia app, el apartado **Cómo usar la app** explica cada opción, el procedimiento habitual y la importación en OpenWebUI.

Si Cursor se niega a leer un chat archivado, la app lo indica y ofrece **Desarchivar, leer y volver a archivar**. Eso cambia tu cuenta, y solo ocurre si pulsas el botón. Si detienes la exportación, los chats que se habían desarchivado se vuelven a archivar. Si alguno queda sin archivar, la app te dice cuáles.

Puedes **Detener**, **Continuar** con lo que falta o **Reintentar** los chats fallidos.

## Importar en OpenWebUI

OpenWebUI duplica un chat cada vez que se importa el mismo archivo. Importa cada archivo una sola vez y usa solo una de estas opciones:

- `openwebui-import.json`, o los trozos `openwebui-import-01.json`, `-02.json`… si el conjunto pasa de 20 MB.
- Los archivos de `por-project/`, si quieres cada Project en su carpeta.
- Un archivo suelto de `chats/`.

Importación normal: en OpenWebUI, **Ajustes → Controles de datos → Importar chats**, y elige el JSON.

Para dejar cada Project en su carpeta, no importes el JSON general. Crea la carpeta en OpenWebUI y arrastra encima su archivo de `por-project/`. Después importa `sin-project.json` con la importación normal. Los chats archivados importados así aparecen sin archivar, porque al arrastrarlos sobre una carpeta OpenWebUI no conserva el archivo.

Si vuelves a exportar chats que ya habías importado, borra antes en OpenWebUI los chats antiguos. Si no, quedarían duplicados.

## Contenido del ZIP

| Ruta | Contenido |
| --- | --- |
| `openwebui-import.json` | Todos los chats, listos para importar. Si pasan de 20 MB se reparten en `openwebui-import-01.json`, `-02.json`… |
| `por-project/` | Los mismos chats, separados por Project, y `sin-project.json` con el resto |
| `chats/` | Un archivo importable por chat |
| `cursor-original/` | Todo lo que devolvió Cursor para cada chat, sin convertir |
| `artefactos/` | Archivos de los artefactos, si marcaste la casilla al exportar |
| `manifest.json` | Resumen: qué se exportó, qué falta y por qué |

## Cómo se convierten los chats

- Cursor devuelve cada aviso de progreso como un mensaje suelto. En OpenWebUI, los mensajes seguidos del agente se unen en una sola respuesta. El original queda en `cursor-original/`.
- Cursor guarda como mensajes tuyos los avisos automáticos, por ejemplo los que mandan los agentes de un Project a su coordinador. En OpenWebUI aparecen plegados al principio de la respuesta del agente, con el título «Aviso automático de Cursor». Si tú pegas uno de esos avisos dentro de un mensaje, ese mensaje sigue siendo tuyo.
- La mayoría de los mensajes de Cursor no trae fecha. Se toma la del run cuando se puede saber a cuál corresponde cada mensaje, o la que trae el propio aviso. Si no, los mensajes conservan el orden con fechas aproximadas. OpenWebUI ordena los mensajes por fecha, así que las fechas del JSON siempre van hacia delante.
- El modelo aparece como `Cursor Cloud Agent`, porque la API no dice cuál se usó.
- La URL, los repositorios, las ramas y el uso de tokens van en `meta.cursor`. Las etiquetas son `cursor`, el nombre del Project y `cursor_incompleto` si falta la conversación.

## Límites de peticiones

Los límites de Cursor son por usuario y se comparten entre todas sus claves. La app:

- usa como mucho el 80 % del límite por minuto y por hora de cada endpoint;
- ante un `429`, espera lo que indica `Retry-After` y sigue sola, aunque sea casi una hora;
- reintenta los errores 5xx y los cortes de red hasta 5 veces;
- permite detener, continuar y reintentar solo lo que falta.

El servidor hace una sola llamada a Cursor por petición. Las esperas ocurren en el navegador, así que una exportación larga no choca con el tiempo máximo del servidor. La app exporta hasta 4 chats a la vez.

## Limitaciones de la API de Cursor

- La conversación solo está en `GET /v0/agents/{id}/conversation`. Esa respuesta es texto: no trae imágenes ni archivos. Si no está disponible, el chat se marca como incompleto y conserva la respuesta final de cada run.
- La documentación de ese endpoint dice que rechaza los agentes archivados. Si ocurre, la app ofrece desarchivarlos uno a uno, leerlos y volver a archivarlos.
- Un Project devuelve como máximo los 1.000 agentes más recientes de tu coordinador.
- Cursor lista hasta 100 artefactos por agente.
- El historial de herramientas de un run caduca. Pasado ese plazo, la conversación sigue exportándose y esos pasos quedan marcados como caducados en `manifest.json`.

## Acceso

La clave no sale del servidor. Quien use la app con una clave configurada solo puede hacerlo si su sesión corresponde a la cuenta dueña de esa clave: el servidor lo compara con `GET /v1/me`. En el servidor de desarrollo local no hay esa comprobación, así que no expongas ese servidor a otras personas.

Las peticiones que cambian algo y llegan desde otro sitio se rechazan.

## Desarrollo local

```bash
npm install
npm run dev -- --hostname 127.0.0.1 --port 43147
```

Abre `http://127.0.0.1:43147`. Sin `CLOUD_AGENTS_API_KEY`, verás chats de ejemplo.

Para usar tu cuenta, define la variable en el entorno del proceso antes de arrancar. No la escribas en un archivo del repositorio.

```bash
CLOUD_AGENTS_API_KEY=tu_clave npm run dev -- --hostname 127.0.0.1 --port 43147
```

Otros comandos:

```bash
npm run lint
npm run build
npm start -- --hostname 127.0.0.1 --port 43147
```

El proyecto usa Next.js, TypeScript y Tailwind.
