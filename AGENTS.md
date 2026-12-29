<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# Chat export

This app exports Cursor Cloud Agent and Project chats to JSON that OpenWebUI can import. People use the browser UI. The server only relays Cursor API calls. Do not move retries, rate-limit waits, or the export loop into the server: one browser request makes one Cursor call, and a long export would exceed the server time limit.

## Run it

Prefer Docker. From the repository root:

```bash
docker compose up --build
```

The app is then at `http://127.0.0.1:43147`. Compose binds that port to localhost only.

Without Compose:

```bash
docker build -t chat-export .
docker run --rm -p 127.0.0.1:43147:3000 chat-export
```

Local development, Node.js 20.9 or later:

```bash
npm install
npm run dev -- --hostname 127.0.0.1 --port 43147
```

## API key

The key is read only on the server, from `CLOUD_AGENTS_API_KEY`. Put it in `.env`, copied from `.env.example`. Never commit `.env`, never copy it into the image, never put the key in client code, and never use a name that starts with `NEXT_PUBLIC_`. Never ask a person to paste the key into chat.

`.env`:

```bash
cp .env.example .env
```

A value on the command line overrides `.env`. Compose reads `.env` and also accepts the override:

```bash
docker compose up --build
CLOUD_AGENTS_API_KEY=your_key docker compose up --build
```

Without Compose:

```bash
docker run --rm -p 127.0.0.1:43147:3000 --env-file .env chat-export
docker run --rm -p 127.0.0.1:43147:3000 -e CLOUD_AGENTS_API_KEY=your_key chat-export
```

`npm run dev` and `npm start` read `.env` through Next.js. The same command-line override works there.

The key must be a Cursor user key. Team and service keys cannot read that person's chats.

If the variable is unset or empty, the app still starts. It serves invented sample chats and does not call Cursor. A running page is not proof that a real account is connected. With a key, **Load chats** must list that account's chats.

## Access

`cursor/identity.ts` is generated. Do not edit it.

The owner check in `src/lib/server/viewer.ts` compares the signed-in viewer with `GET /v1/me` for the configured key. That check runs only when the key is set and the viewer is not the simulated local viewer.

The simulated viewer is used only when both `CURSOR_APP_ID` and `VERCEL` are unset. A plain Docker container has neither, so it behaves like the local server: there is no sign-in check, and anyone who can open the port can use the key. Keep the port on `127.0.0.1` unless a gateway in front of the container already controls access.

Do not add a login form, password gate, or second auth library. Do not expose `next dev` or this container on a public interface.

## Check that it works

1. `docker compose up --build` finishes and `http://127.0.0.1:43147` returns the page.
2. With no key, the page shows the sample-chats notice. **Load chats** lists the sample chats, and exporting one produces JSON.
3. With a user key, the sample notice is absent and **Load chats** returns that account's chats.
4. `npm run lint` and `npm run build` succeed after code changes.

Usage, ZIP layout, and OpenWebUI import are in `README.md` and in the **How to use this app** section of the page. Do not duplicate those instructions here.

