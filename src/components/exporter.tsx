"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { RateLimitNotice } from "@/components/rate-limit-notice";
import { UsageGuide } from "@/components/usage-guide";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { ScrollArea } from "@/components/ui/scroll-area";
import { buildZip, importFiles } from "@/lib/bundle";
import { CursorApiError, CursorClient, type RateLimitWait } from "@/lib/cursor-client";
import type { SessionInfo } from "@/lib/cursor-ops";
import { ExportSession, exportChat } from "@/lib/export-chat";
import { loadInventory } from "@/lib/inventory";
import type { ExportedChat, Inventory, InventoryItem } from "@/lib/types";

const PARALLEL_CHATS = 4;

const KIND_LABEL: Record<InventoryItem["kind"], string> = {
  agent: "Agent",
  "project-coordinator": "Project",
  "project-worker": "Project agent",
};

type Failure = { id: string; name: string; message: string };

function plural(count: number, one: string, many: string): string {
  return `${count.toLocaleString("en")} ${count === 1 ? one : many}`;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown error.";
}

function download(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function Exporter() {
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [inventory, setInventory] = useState<Inventory | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [query, setQuery] = useState("");
  const [phase, setPhase] = useState<"idle" | "loading" | "exporting" | "zipping">("idle");
  const [loadingMessage, setLoadingMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [wait, setWait] = useState<RateLimitWait | null>(null);
  const [withSteps, setWithSteps] = useState(true);
  const [withFiles, setWithFiles] = useState(false);
  const [target, setTarget] = useState<InventoryItem[]>([]);
  const [results, setResults] = useState<ReadonlyMap<string, ExportedChat>>(new Map());
  const [failures, setFailures] = useState<ReadonlyMap<string, Failure>>(new Map());
  const [leftUnarchived, setLeftUnarchived] = useState<InventoryItem[]>([]);

  const abort = useRef<AbortController | null>(null);
  const [client] = useState(() => new CursorClient(setWait));

  const busy = phase !== "idle";
  const chats = useMemo(() => [...results.values()], [results]);

  useEffect(() => {
    if (phase !== "exporting" && results.size === 0) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [phase, results]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const items = inventory?.items ?? [];
    if (!needle) return items;
    return items.filter((item) =>
      [item.name, item.id, item.projectName, KIND_LABEL[item.kind]].some((value) =>
        value?.toLowerCase().includes(needle),
      ),
    );
  }, [inventory, query]);

  const pending = target.filter((item) => !results.has(item.id));
  const incomplete = chats.filter((chat) => chat.incompleteReason);
  const blocked = chats.filter((chat) => chat.blockedByArchive);
  const withGaps = chats.filter((chat) => !chat.incompleteReason && chat.gaps.length > 0);

  function select(items: InventoryItem[], on: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      for (const item of items) {
        if (on) next.add(item.id);
        else next.delete(item.id);
      }
      return next;
    });
  }

  function resetExport() {
    setTarget([]);
    setResults(new Map());
    setFailures(new Map());
    setLeftUnarchived([]);
  }

  async function load() {
    const controller = new AbortController();
    abort.current = controller;
    setPhase("loading");
    setLoadingMessage("Connecting to Cursor");
    setError(null);
    try {
      setSession(await client.json<SessionInfo>({ op: "session" }, controller.signal));
      const next = await loadInventory(client, controller.signal, setLoadingMessage);
      setInventory(next);
      setSelected(new Set(next.items.map((item) => item.id)));
      resetExport();
    } catch (cause) {
      if (!controller.signal.aborted) setError(messageOf(cause));
    } finally {
      setPhase("idle");
    }
  }

  async function run(items: InventoryItem[], unarchive = false) {
    const controller = new AbortController();
    abort.current = controller;
    const exportSession = new ExportSession(client, controller.signal, {
      steps: withSteps,
      files: withFiles,
      unarchive,
    });
    const queue = [...items];
    setPhase("exporting");
    setError(null);
    setFailures((current) => {
      const next = new Map(current);
      for (const item of items) next.delete(item.id);
      return next;
    });

    const worker = async () => {
      let item: InventoryItem | undefined;
      while (!controller.signal.aborted && (item = queue.shift())) {
        const { id, name } = item;
        try {
          const chat = await exportChat(item, exportSession);
          setResults((current) => new Map(current).set(id, chat));
        } catch (cause) {
          if (controller.signal.aborted) return;
          if (cause instanceof CursorApiError && cause.fatal) {
            setError(cause.message);
            controller.abort();
            return;
          }
          setFailures((current) => new Map(current).set(id, { id, name, message: messageOf(cause) }));
        }
      }
    };

    await Promise.all(Array.from({ length: unarchive ? 1 : PARALLEL_CHATS }, worker));
    if (exportSession.leftUnarchived.length > 0) {
      setLeftUnarchived((current) => [...current, ...exportSession.leftUnarchived]);
    }
    setPhase("idle");
  }

  function start() {
    const items = (inventory?.items ?? []).filter((item) => selected.has(item.id));
    resetExport();
    setTarget(items);
    void run(items);
  }

  async function downloadZip() {
    setPhase("zipping");
    setError(null);
    try {
      const blob = await buildZip({
        chats,
        failures: [...failures.values()],
        warnings: inventory?.warnings ?? [],
        sample: session?.mode === "sample",
      });
      download("cursor-chats-openwebui.zip", blob);
    } catch (cause) {
      setError(`Could not create the ZIP: ${messageOf(cause)}`);
    } finally {
      setPhase("idle");
    }
  }

  function downloadImport() {
    for (const file of importFiles(chats)) {
      download(file.name, new Blob([file.content], { type: "application/json" }));
    }
  }

  const processed = results.size + failures.size;
  const percent = target.length > 0 ? Math.min(100, Math.round((processed / target.length) * 100)) : 0;

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-8 sm:px-6">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight text-balance">
          Export Cursor chats to OpenWebUI
        </h1>
        <p className="max-w-2xl text-muted-foreground">
          Collects your Cloud Agents and Projects, including archived ones, and saves them as JSON ready
          to import.
        </p>
      </header>

      <UsageGuide />

      {session?.mode === "sample" ? (
        <Alert>
          <AlertTitle>Sample chats</AlertTitle>
          <AlertDescription>
            No Cursor API key is configured here, so these chats are made up.
          </AlertDescription>
        </Alert>
      ) : null}

      {error ? (
        <Alert variant="destructive">
          <AlertTitle>Could not finish</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>1. Choose chats</CardTitle>
          <CardDescription>
            {session?.account
              ? `Cursor account: ${session.account}`
              : "Standalone agents, Project coordinators, and the agents they launched."}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-col gap-3 sm:flex-row">
            <Button onClick={load} disabled={busy} variant={inventory ? "outline" : "default"}>
              {phase === "loading" ? "Loading…" : inventory ? "Reload" : "Load chats"}
            </Button>
            {phase === "loading" ? (
              <Button variant="ghost" onClick={() => abort.current?.abort()}>
                Cancel
              </Button>
            ) : null}
            {inventory ? (
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search by name, id, or Project"
                aria-label="Search chats"
              />
            ) : null}
          </div>

          {phase === "loading" ? (
            <p role="status" className="text-sm text-muted-foreground">
              {loadingMessage}
            </p>
          ) : null}
          {phase === "loading" && wait ? <RateLimitNotice wait={wait} /> : null}

          {inventory && inventory.warnings.length > 0 ? (
            <Alert>
              <AlertTitle>The list may be incomplete</AlertTitle>
              <AlertDescription>
                <ul className="list-disc pl-4">
                  {inventory.warnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              </AlertDescription>
            </Alert>
          ) : null}

          {inventory && inventory.items.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              This key does not see any chats. Check that it is a user key for the right account.
            </p>
          ) : null}

          {inventory && inventory.items.length > 0 ? (
            <>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                <span className="tabular-nums">
                  {plural(selected.size, "selected", "selected")} of{" "}
                  {inventory.items.length.toLocaleString("en")}
                </span>
                <Button variant="ghost" size="sm" disabled={busy} onClick={() => select(visible, true)}>
                  Select {query ? "results" : "all"}
                </Button>
                <Button variant="ghost" size="sm" disabled={busy} onClick={() => select(visible, false)}>
                  Clear {query ? "results" : "all"}
                </Button>
              </div>
              <ScrollArea className="h-96 rounded-lg border">
                {visible.length === 0 ? (
                  <p className="p-4 text-sm text-muted-foreground">No chat matches this search.</p>
                ) : (
                  <ul className="divide-y">
                    {visible.map((item) => (
                      <li
                        key={item.id}
                        className="flex items-start gap-3 px-3 py-3 [contain-intrinsic-size:auto_4rem] [content-visibility:auto]"
                      >
                        <Checkbox
                          className="mt-1"
                          checked={selected.has(item.id)}
                          disabled={busy}
                          onCheckedChange={(checked) => select([item], checked)}
                          aria-label={`Select ${item.name}`}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex min-w-0 flex-wrap items-center gap-2">
                            <p className="max-w-full truncate font-medium">{item.name}</p>
                            <Badge variant="secondary">{KIND_LABEL[item.kind]}</Badge>
                            {item.archived ? <Badge variant="outline">Archived</Badge> : null}
                          </div>
                          <p className="truncate text-xs text-muted-foreground">
                            {item.kind === "project-worker" ? `${item.projectName} · ` : ""}
                            {item.id}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </ScrollArea>
            </>
          ) : null}
        </CardContent>
      </Card>

      {inventory && inventory.items.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>2. Export</CardTitle>
            <CardDescription>
              Keep this tab open. If Cursor asks the app to wait, the export waits and continues on its own.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="flex flex-col gap-3">
              <div className="flex items-start gap-3">
                <Checkbox
                  id="with-steps"
                  className="mt-0.5"
                  checked={withSteps}
                  disabled={busy}
                  onCheckedChange={setWithSteps}
                />
                <Label htmlFor="with-steps" className="flex-col items-start gap-1">
                  Save tools and reasoning
                  <span className="font-normal text-muted-foreground">
                    Only from recent chats, because Cursor deletes this data after a short time. It goes in
                    the original JSON, not in OpenWebUI.
                  </span>
                </Label>
              </div>
              <div className="flex items-start gap-3">
                <Checkbox
                  id="with-files"
                  className="mt-0.5"
                  checked={withFiles}
                  disabled={busy}
                  onCheckedChange={setWithFiles}
                />
                <Label htmlFor="with-files" className="flex-col items-start gap-1">
                  Also download artifacts
                  <span className="font-normal text-muted-foreground">
                    Screenshots, videos, and other files from each chat, inside the ZIP. They are not part
                    of the chat you import into OpenWebUI. The ZIP can get large.
                  </span>
                </Label>
              </div>
            </div>

            <div className="flex flex-wrap gap-3">
              {phase === "exporting" ? (
                <Button variant="outline" onClick={() => abort.current?.abort()}>
                  Stop
                </Button>
              ) : pending.length > 0 ? (
                <>
                  <Button disabled={busy} onClick={() => void run(pending)}>
                    {failures.size === pending.length ? "Retry" : "Continue with"}{" "}
                    {plural(pending.length, "chat", "chats")}
                  </Button>
                  <Button variant="ghost" disabled={busy || selected.size === 0} onClick={start}>
                    Start over
                  </Button>
                </>
              ) : (
                <Button
                  disabled={busy || selected.size === 0}
                  variant={results.size > 0 ? "outline" : "default"}
                  onClick={start}
                >
                  {results.size > 0 ? "Export again" : "Export"} {plural(selected.size, "chat", "chats")}
                </Button>
              )}
            </div>

            {phase === "exporting" && wait ? <RateLimitNotice wait={wait} /> : null}
            {target.length > 0 ? (
              <div className="flex flex-col gap-2">
                <Progress value={percent} aria-label="Export progress" />
                <p role="status" className="text-sm text-muted-foreground tabular-nums">
                  {plural(results.size, "exported", "exported")} of {target.length.toLocaleString("en")}
                  {failures.size > 0 ? ` · ${plural(failures.size, "failed", "failed")}` : ""}
                  {incomplete.length > 0 ? ` · ${plural(incomplete.length, "incomplete", "incomplete")}` : ""}
                </p>
              </div>
            ) : null}

            {leftUnarchived.length > 0 ? (
              <Alert variant="destructive">
                <AlertTitle>Some chats were left unarchived</AlertTitle>
                <AlertDescription>
                  They could not be archived again. Do it from Cursor:{" "}
                  {leftUnarchived.map((item) => item.name).join(", ")}.
                </AlertDescription>
              </Alert>
            ) : null}

            {!busy && blocked.length > 0 ? (
              <Alert>
                <AlertTitle>
                  {plural(
                    blocked.length,
                    "archived chat could not be read",
                    "archived chats could not be read",
                  )}
                </AlertTitle>
                <AlertDescription className="flex flex-col items-start gap-3">
                  <p>
                    Cursor does not return the conversation of these chats while they are archived. The app
                    can unarchive them one by one, read them, and archive them again. That is the only
                    change it makes to your account.
                  </p>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      void run(
                        blocked.map((chat) => chat.item),
                        true,
                      )
                    }
                  >
                    Unarchive, read, and archive again
                  </Button>
                </AlertDescription>
              </Alert>
            ) : null}

            {failures.size > 0 ? (
              <details className="text-sm">
                <summary className="cursor-pointer text-destructive">
                  {plural(failures.size, "chat was not exported", "chats were not exported")}
                </summary>
                <ul className="mt-2 flex flex-col gap-1">
                  {[...failures.values()].map((failure) => (
                    <li key={failure.id} className="break-words">
                      <span className="font-medium">{failure.name}</span>: {failure.message}
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
            {incomplete.length > 0 ? (
              <details className="text-sm">
                <summary className="cursor-pointer">
                  {plural(
                    incomplete.length,
                    "chat without the full conversation",
                    "chats without the full conversation",
                  )}
                </summary>
                <ul className="mt-2 flex flex-col gap-1">
                  {incomplete.map((chat) => (
                    <li key={chat.item.id} className="break-words">
                      <span className="font-medium">{chat.item.name}</span>: {chat.incompleteReason}
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
            {withGaps.length > 0 ? (
              <p className="text-sm text-muted-foreground">
                {plural(
                  withGaps.length,
                  "chat has the full conversation, but some extra detail is missing",
                  "chats have the full conversation, but some extra detail is missing",
                )}
                . The detail is in <code>manifest.json</code>.
              </p>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {results.size > 0 && phase !== "exporting" ? (
        <Card>
          <CardHeader>
            <CardTitle>3. Download and import</CardTitle>
            <CardDescription>
              In OpenWebUI: Settings, Data Controls, Import Chats. Import each file once, because importing
              it again duplicates the chats.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="flex flex-col gap-3 sm:flex-row">
              <Button onClick={downloadZip} disabled={busy}>
                {phase === "zipping" ? "Preparing ZIP…" : "Download everything (ZIP)"}
              </Button>
              <Button variant="outline" onClick={downloadImport} disabled={busy}>
                Import JSON only
              </Button>
            </div>
            <p className="text-sm text-muted-foreground">
              Want each Project in its own folder? Do not import the combined JSON. Create the folders in
              OpenWebUI, drop each Project&apos;s file from <code>by-project</code> onto its folder, and
              import <code>no-project.json</code> the usual way.
            </p>
          </CardContent>
        </Card>
      ) : null}
    </main>
  );
}
