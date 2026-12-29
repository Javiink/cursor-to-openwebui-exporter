# Export Cursor chats to OpenWebUI

> [!CAUTION]
> ## Warning: vibecoded, not reviewed by a person
>
> **This project was written by a coding agent (vibecoding). No person has reviewed the code.**
>
> Use it at your own risk. It may contain bugs, security flaws, or unchecked behavior. Before you give it a Cursor API key or use it with your real chats, read the code. Do not expose it on a public server, and do not treat it as audited software.
>
> The API key belongs only in the server environment. Do not commit it, and do not paste it into the browser.

Web app that collects the Cloud Agents and Projects on your Cursor account and saves each conversation as JSON ready to import into OpenWebUI.

## What it exports

- Agents from [cursor.com/agents](https://cursor.com/agents), including archived ones.
- Projects: your coordinator chat and the agents it launched.
- For each chat: the conversation, details, runs, token usage, and the artifact list. Artifact files are optional and go only in the ZIP.
- Tools and reasoning from recent runs. Cursor deletes that data after a while. It goes in the original JSON, not in OpenWebUI.

It does not include local IDE chats, CLI sessions, or deleted agents.

OpenWebUI import reads only the chat JSON. That JSON contains the conversation text. Images, videos, and other artifact files are not part of the imported chat: if you asked for them, they are in the ZIP folder `artifacts/` and you open them from there. Cursor only lists files the agent saved in its artifacts folder, up to 100 files per chat. Images you attached in the chat are not returned by the API.

## Requirements

- Node.js 20.9 or later.
- A Cursor user API key, created in Cursor Dashboard → API Keys. Team and service keys do not work.
- OpenWebUI, to import the result. This app was checked against version 0.14.3.

## How to use it

1. Start the app (see [Local development](#local-development)) or open it wherever you published it.
2. Put the key in `.env`, or pass `CLOUD_AGENTS_API_KEY` on the command line. Without a key, the app uses sample chats and does not call Cursor. See [API key](#api-key).
3. Click **Load chats**. You can search by name, id, or Project, and select or clear the visible chats.
4. Choose the export options:
   - **Save tools and reasoning**: on by default. Available only for recent chats. It takes space in the ZIP and does not appear in OpenWebUI.
   - **Also download artifacts**: off by default. Adds screenshots, videos, and other files. The ZIP can get large. Those files stay in the ZIP and are not imported into the OpenWebUI chat.
5. Click **Export** and keep the tab open. If you close or reload the page, the export is lost. If Cursor asks the app to wait, the export waits and continues on its own.
6. When it finishes, click **Download everything (ZIP)** or **Import JSON only**.

In the app, **How to use this app** explains each option, the usual steps, and how to import into OpenWebUI.

If Cursor refuses to read an archived chat, the app says so and offers **Unarchive, read, and archive again**. That changes your account, and it happens only if you click the button. If you stop the export, chats that were unarchived are archived again. If any stay unarchived, the app names them.

You can **Stop**, **Continue** with what is left, or **Retry** the chats that failed.

## Import into OpenWebUI

OpenWebUI duplicates a chat every time the same file is imported. Import each file once, and use only one of these:

- `openwebui-import.json`, or the parts `openwebui-import-01.json`, `-02.json`, and so on if the set is larger than 20 MB.
- The files in `by-project/`, if you want each Project in its own folder.
- A single file from `chats/`.

Normal import: in OpenWebUI, **Settings → Data Controls → Import Chats**, and choose the JSON.

To put each Project in its own folder, do not import the combined JSON. Create the folder in OpenWebUI and drop that Project’s file from `by-project/` onto it. Then import `no-project.json` with the normal import. Archived chats imported this way show up unarchived, because dropping a file onto a folder does not keep the archived flag.

If you export chats you already imported, delete the old chats in OpenWebUI first. Otherwise they will be duplicated.

## ZIP contents

| Path | Contents |
| --- | --- |
| `openwebui-import.json` | Every chat, ready to import. If the set is larger than 20 MB, it is split into `openwebui-import-01.json`, `-02.json`, and so on |
| `by-project/` | The same chats, split by Project, plus `no-project.json` for the rest |
| `chats/` | One importable file per chat |
| `cursor-original/` | Everything Cursor returned for each chat, unconverted |
| `artifacts/` | Artifact files, if you selected that option when exporting |
| `manifest.json` | Summary: what was exported, what is missing, and why |

## How chats are converted

- Cursor returns each progress note as its own message. In OpenWebUI, consecutive agent messages are joined into one reply. The original stays in `cursor-original/`.
- Cursor stores automatic notices as your messages, for example reports from a Project’s agents to its coordinator. In OpenWebUI they appear collapsed at the start of the agent reply, titled “Cursor automatic notice”. If you paste one of those notices inside a message, that message stays yours.
- Most Cursor messages have no date. The date comes from the run when the app can tell which run a message belongs to, or from the date on the notice itself. Otherwise the messages keep their order with approximate dates. OpenWebUI sorts messages by date, so the dates in the JSON always move forward.
- The model is shown as `Cursor Cloud Agent`, because the API does not say which one was used.
- The URL, repositories, branches, and token usage go in `meta.cursor`. The tags are `cursor`, the Project name, and `cursor_incomplete` if the conversation is missing.

## Rate limits

Cursor limits are per user and shared by every key on that account. The app:

- uses at most 80% of each endpoint’s per-minute and per-hour limit;
- on a `429`, waits for the time in `Retry-After` and continues on its own, even if that is nearly an hour;
- retries 5xx errors and dropped connections up to 5 times;
- can stop, continue, and retry only what is missing.

The server makes one Cursor call per request. Waits happen in the browser, so a long export does not run into the server time limit. The app exports up to 4 chats at a time.

## Cursor API limitations

- The conversation is only available from `GET /v0/agents/{id}/conversation`. That response is text: it has no images or files. If it is unavailable, the chat is marked incomplete and keeps the final reply of each run.
- That endpoint’s documentation says it rejects archived agents. If that happens, the app offers to unarchive them one by one, read them, and archive them again.
- A Project returns at most the 1,000 most recent agents of its coordinator.
- Cursor lists up to 100 artifacts per agent.
- A run’s tool history expires. After that, the conversation is still exported and those steps are marked as expired in `manifest.json`.

## Access

The key never leaves the server. Someone using the app with a configured key can do so only if their session matches the account that owns the key: the server checks this with `GET /v1/me`. The local development server does not perform that check, so do not expose it to other people.

Requests that change something and arrive from another site are rejected.

## API key

The key is `CLOUD_AGENTS_API_KEY`. It is read only on the server. Copy the example file and put your Cursor user key in it:

```bash
cp .env.example .env
```

`.env` stays on your machine. It is gitignored, and the Docker build does not copy it into the image.

A value on the command line overrides `.env`. Use that when you want a different key for one run, or when you do not want a file.

Next.js, Compose, and `docker run --env-file .env` all read that file. Without a key, the app uses sample chats.

## Docker

The image runs the production server. It listens on port 3000 inside the container. Compose publishes it only on `127.0.0.1:43147`.

```bash
docker compose up --build
```

Open `http://127.0.0.1:43147`. Compose reads `.env` when that file exists. Without a key, the container serves sample chats.

To override the file for one run:

```bash
CLOUD_AGENTS_API_KEY=your_key docker compose up --build
```

Without Compose:

```bash
docker build -t chat-export .
docker run --rm -p 127.0.0.1:43147:3000 --env-file .env chat-export
```

Or pass the key on the command line:

```bash
docker run --rm -p 127.0.0.1:43147:3000 -e CLOUD_AGENTS_API_KEY=your_key chat-export
```

A container started this way has no sign-in check: `CURSOR_APP_ID` is unset, so the app treats the caller as the local development viewer. Anyone who can open the port can use the key. Keep the published port on `127.0.0.1`, as Compose does, unless something in front of the container already restricts who can reach it.

## Local development

```bash
npm install
npm run dev -- --hostname 127.0.0.1 --port 43147
```

Open `http://127.0.0.1:43147`. Next.js reads `.env` on its own. Without a key, you will see sample chats.

To override `.env` for one run:

```bash
CLOUD_AGENTS_API_KEY=your_key npm run dev -- --hostname 127.0.0.1 --port 43147
```

Other commands:

```bash
npm run lint
npm run build
npm start -- --hostname 127.0.0.1 --port 43147
```

The project uses Next.js, TypeScript, and Tailwind.
