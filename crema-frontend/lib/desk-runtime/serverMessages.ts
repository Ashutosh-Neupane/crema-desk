/**
 * Desk request.js: the messages a successful call printed (`_server_messages`) are shown too, not only an error's.
 * Customize Form's "Not allowed to disable Mandatory for standard fields" comes back with a 200 and the property
 * quietly put back; without the message the change just seems to vanish.
 */
import { toast } from "sonner";
import { parseServerMessageObjects } from "@/lib/frappe/errors";

/** an alert as a short toast, a msgprint as one that stays longer (Desk: a dialog) */
export function showServerMessages(raw: unknown) {
  for (const m of parseServerMessageObjects(typeof raw === "string" ? raw : null)) {
    const text = m.message.replace(/<[^>]+>/g, "").trim();
    if (!text) continue;
    if (m.alert) toast(text);
    else if (m.indicator === "red") toast.error(text, { description: m.title, duration: 10000 });
    else toast.info(text, { description: m.title, duration: 10000 });
  }
}
