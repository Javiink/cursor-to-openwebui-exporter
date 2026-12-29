export type MessagePart = { kind: "user" | "notice"; text: string };

export type ParsedMessage = {
  /** Unix seconds, from the date Cursor puts before some messages. */
  sentAt: number | null;
  parts: MessagePart[];
};

const TIMESTAMP = /^\s*<timestamp>([^<]*)<\/timestamp>\s*/;
const NOTIFICATION = /^\s*<system_notification\b([^>]*)>([\s\S]*?)(?:<\/system_notification>|$)/;
const USER_QUERY = /^\s*<user_query>\n?([\s\S]*?)\n?<\/user_query>\s*$/;
/** Cursor sends this instruction to the agent without marking it as a notification. */
const PUBLISH_NOTICE = /^Your app "[^"\n]+" is published and live\.\n+Reply to the user\b/;

/** Reads dates like "Tuesday, Dec 22, 2026, 10:26 AM (UTC+1)". */
function parseTimestamp(value: string): number | null {
  const match = value.match(/([A-Z][a-z]{2})[a-z]* (\d{1,2}), (\d{4}), (\d{1,2}:\d{2} [AP]M) \(UTC(?:([+-])(\d{1,2})(?::(\d{2}))?)?\)/);
  if (!match) return null;
  const [, month, day, year, time, sign, hours = "0", minutes = "00"] = match;
  const offset = `${sign ?? "+"}${hours.padStart(2, "0")}${minutes}`;
  const ms = Date.parse(`${month} ${day}, ${year} ${time} GMT${offset}`);
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : null;
}

function collapsed(title: string, body: string): string {
  // A stray closing tag in the body would end the collapsible block early.
  const safeBody = body.replace(/<(?=\/?(?:details|summary)\b)/gi, "&lt;").trim();
  // OpenWebUI shows entities in a summary literally, so swap the brackets instead.
  const safeTitle = title.replaceAll("<", "‹").replaceAll(">", "›");
  return `<details>\n<summary>${safeTitle}</summary>\n\n${safeBody}\n\n</details>`;
}

function notice(attributes: string, body: string): string {
  const titles = [...body.matchAll(/^title: *(.+)$/gm)].map((match) => match[1].trim());
  const kind = attributes.match(/\bkind="([^"]+)"/)?.[1];
  const label = titles.length > 0 ? titles.join(" · ") : kind?.replaceAll("_", " ");
  return collapsed(
    label ? `Aviso automático de Cursor: ${label}` : "Aviso automático de Cursor",
    body.replace(/^[ \t]*<\/?task>[ \t]*$/gm, ""),
  );
}

/**
 * Cursor returns its automatic notices, such as reports from a Project's
 * agents, as `user_message`. Only markup at the start of a message counts: a
 * person may paste the same tags further down.
 */
export function parseUserMessage(text: string): ParsedMessage {
  const parts: MessagePart[] = [];
  let sentAt: number | null = null;
  let rest = text;

  while (true) {
    const stamp = rest.match(TIMESTAMP);
    if (stamp) {
      sentAt ??= parseTimestamp(stamp[1]);
      rest = rest.slice(stamp[0].length);
    }
    const found = rest.match(NOTIFICATION);
    if (!found) break;
    parts.push({ kind: "notice", text: notice(found[1], found[2]) });
    rest = rest.slice(found[0].length).replace(/^\s*\n/, "");
  }

  if (PUBLISH_NOTICE.test(rest)) {
    parts.push({ kind: "notice", text: collapsed("Aviso automático de Cursor: app publicada", rest) });
  } else {
    const own = rest.match(USER_QUERY)?.[1] ?? rest;
    if (own.trim()) parts.push({ kind: "user", text: own });
  }
  return { sentAt, parts };
}
