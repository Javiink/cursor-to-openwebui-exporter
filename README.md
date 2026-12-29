# Exportar chats de Cursor a OpenWebUI

Aplicación para listar los Cloud Agents y Projects de una cuenta de Cursor y exportar cada conversación a JSON importable en OpenWebUI.

## Qué exporta

- Agentes de [cursor.com/agents](https://cursor.com/agents), incluidos los archivados
- Projects: el chat del coordinador y los agentes que lanzó
- Un archivo OpenWebUI por chat, más un JSON combinado para Import Chats
- Un JSON crudo por chat con metadatos, runs, uso, artefactos y la conversación original

No incluye chats locales del IDE, sesiones del CLI ni agentes borrados.

## Cómo usarla

1. Crea una clave de usuario en Cursor Dashboard → API Keys, con acceso a Cloud Agents.
2. Configura esa clave como `CLOUD_AGENTS_API_KEY` en el entorno de la aplicación. No la subas al repositorio.
3. Abre la app, pulsa **Cargar chats**, elige qué exportar y descarga el JSON o el ZIP.
4. En OpenWebUI: Settings → Data Controls → Import Chats.

Si la clave no está configurada, la app funciona con chats de ejemplo para probar la interfaz.

## Importación en OpenWebUI

Cada archivo `*.openwebui.json` es un array con el formato estándar:

- `chat.title`, `chat.models`, `chat.history.currentId`
- mensajes con `id`, `parentId`, `childrenIds`, `role` y `content`

`openwebui-import.json` contiene todos los chats seleccionados en un solo array.

Los Projects no se recrean como carpetas de OpenWebUI: esa importación no crea carpetas. Quedan como tags.

## Desarrollo local

```bash
npm install
npm run dev -- --hostname 127.0.0.1 --port 43147
```

Para un inventario real en local:

```bash
CLOUD_AGENTS_API_KEY=tu_clave npm run dev -- --hostname 127.0.0.1 --port 43147
```

## Límites de la API

- El historial durable de prompts y respuestas se lee con `GET /v0/agents/{id}/conversation`. v1 no tiene un endpoint de conversación.
- Si esa conversación no está disponible, el chat se marca incompleto y solo se conservan los textos finales de cada run.
- Los streams SSE caducan, así que no se usan como archivo histórico.
- Un Project expone como máximo los 1.000 agentes más recientes de tu coordinador.
- Los artefactos solo se listan si el agente tiene menos de 6 meses.
