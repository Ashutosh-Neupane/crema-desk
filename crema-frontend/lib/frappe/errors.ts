import { toast } from "sonner";
import { showErrorDetails, tracebacksAllowed } from "@/components/desk/ErrorDetails";

/**
 * Frappe error → human message, shared by server (BFF) and browser code.
 * Mirrors what Desk shows: msgprint/throw text from `_server_messages`
 * first, then the exception line without its Python module prefix.
 */

const ENTITIES: Record<string, string> = { "&nbsp;": " ", "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&#x27;": "'" };

/** Server messages are HTML — keep the text, decode entities (toasts render plain text) */
const stripHtml = (html: string) =>
  html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&(nbsp|amp|lt|gt|quot|#39|#x27);/g, (e) => ENTITIES[e] ?? e)
    .trim();

/**
 * The human message for a failed Frappe call, as Desk would show it:
 * msgprint/throw messages first (`_server_messages`), then the exception line
 * without its Python module prefix, then the last traceback line.
 */
export function frappeErrorMessage(envelope: unknown, serverMessages: string[], status: number): string {
  if (serverMessages.length) return serverMessages.map(stripHtml).filter(Boolean).join("\n");
  const env = (envelope ?? {}) as { exception?: unknown; exc?: unknown; message?: unknown };
  if (typeof env.exception === "string" && env.exception) {
    const line = env.exception.split("\n").filter(Boolean).pop() ?? env.exception;
    return stripHtml(line.replace(/^[\w.]+(Error|Exception)\s*:\s*/, "")) || line;
  }
  if (typeof env.exc === "string" && env.exc) {
    let tb = env.exc;
    try {
      const arr = JSON.parse(env.exc);
      if (Array.isArray(arr)) tb = String(arr[arr.length - 1] ?? "");
    } catch {
      /* not JSON — use as-is */
    }
    const line = tb.split("\n").map((l) => l.trim()).filter(Boolean).pop();
    if (line) return stripHtml(line.replace(/^[\w.]+(Error|Exception)\s*:\s*/, ""));
  }
  if (typeof env.message === "string" && env.message) return stripHtml(env.message);
  return `Request failed (${status})`;
}

/** `_server_messages` with each message's flags: `alert` (Desk shows it as an alert, not a dialog) and the title */
export type ServerMessage = { message: string; alert: boolean; title?: string; indicator?: string };

export function parseServerMessageObjects(raw?: string | null): ServerMessage[] {
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr.flatMap((m): ServerMessage[] => {
      try {
        const o = typeof m === "string" ? JSON.parse(m) : m;
        if (o && typeof o === "object" && o.message) return [{ message: String(o.message), alert: !!o.alert, title: o.title ? String(o.title) : undefined, indicator: o.indicator ? String(o.indicator) : undefined }];
        return typeof o === "string" && o ? [{ message: o, alert: false }] : [];
      } catch {
        return m ? [{ message: String(m), alert: false }] : [];
      }
    });
  } catch {
    return [];
  }
}

export function parseServerMessages(raw?: string | null): string[] {
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr.map((m) => {
      try {
        const obj = typeof m === "string" ? JSON.parse(m) : m;
        return obj?.message ?? null;
      } catch {
        return String(m);
      }
    }).filter(Boolean) as string[];
  } catch {
    return [];
  }
}


/**
 * The server traceback Desk shows in its "Server Error" dialog: `exc` is a JSON list of
 * traceback strings. The server only sends it when the user may see tracebacks
 * (frappe/utils/response.py is_traceback_allowed: allow_error_traceback + System User, or dev server),
 * so its presence is the gate, as in Desk's request.js report_error.
 */
export function frappeTraceback(envelope: unknown): string | undefined {
  const exc = (envelope as { exc?: unknown } | null)?.exc;
  if (typeof exc !== "string" || !exc) return undefined;
  try {
    const arr = JSON.parse(exc);
    if (Array.isArray(arr)) return arr.filter(Boolean).map(String).join("\n") || undefined;
  } catch {
    /* not JSON — the raw text is the traceback */
  }
  return exc;
}

/**
 * Error toast with a "Details" action when the error carries a server traceback and the user is a
 * System Manager (opens showErrorDetails). Other errors get a plain toast.
 */
export function toastError(e: unknown, fallback: string, opts: { duration?: number } = {}) {
  const message = e instanceof Error && e.message ? e.message : fallback;
  const traceback = e instanceof Error && "traceback" in e && typeof e.traceback === "string" ? e.traceback : undefined;
  if (!traceback || !tracebacksAllowed()) return toast.error(message, opts);
  return toast.error(message, {
    ...opts,
    action: { label: "Details", onClick: () => showErrorDetails({ message, traceback }) },
  });
}
