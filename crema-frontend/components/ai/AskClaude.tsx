"use client";

/**
 * The Claude button in the top bar (⌘I, or "Ask Claude" in the ⌘K palette): "Ask in Claude" (docs/PHASE2_DESIGN.md § 5.17 hand-off, § 5.19). A website can't send messages into
 * a person's Claude subscription, so Crema hands the question over: the desktop app opens with the prompt filled in
 * (claude://claude.ai/new?q=, documented, ~14,000 characters), and on the web the prompt is copied and claude.ai
 * opens. The prompt names this page so Claude can read it through the connector.
 */
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CircleAlert, CircleCheck, CircleDashed, Copy, ExternalLink, Loader2, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/shadcn/popover";
import { useCremaApp, useMyApps } from "./useConnectClaude";
import { timeAgo } from "@/lib/list/format";

const MAX_PROMPT = 14000;

/** the question plus where the user is, so Claude can look it up with the Crema connector */
function claudePrompt(question: string, page: { title: string; url: string }): string {
  const context = `I'm on "${page.title}" in Crema (${page.url}). Use the Crema connector to read what you need from the site.`;
  return `${question.trim()}\n\n${context}`.slice(0, MAX_PROMPT);
}

/**
 * Whether Claude can read this site for the user, said plainly (critique F30): checking, connected (since when),
 * not connected (with the way to connect), or the check failed (with a retry).
 */
function ConnectionStatus({ onDone }: { onDone: () => void }) {
  const { data: apps = [], isPending, isError, refetch, isFetching } = useMyApps(true);
  const app = apps.find((a) => /claude/i.test(a.app_name));
  const row = "flex items-center gap-1.5 border-t border-[var(--outline-default)] pt-2 text-xs text-[var(--ink-muted)]";
  const link = "font-medium text-[var(--ink-default)] underline underline-offset-2";
  if (isPending)
    return (
      <p role="status" className={row} data-state="checking">
        <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" /> Checking whether Claude is connected…
      </p>
    );
  if (isError)
    return (
      <p role="status" className={row} data-state="error">
        <CircleAlert className="h-3.5 w-3.5 text-[var(--status-danger-fg)]" aria-hidden="true" /> Couldn&apos;t check the Claude connection.{" "}
        <button type="button" disabled={isFetching} onClick={() => void refetch()} className={link}>
          {isFetching ? "Checking…" : "Try again"}
        </button>
      </p>
    );
  if (app)
    return (
      <p role="status" className={row} data-state="connected">
        <CircleCheck className="h-3.5 w-3.5 text-[var(--status-success-fg)]" aria-hidden="true" /> Connected: Claude can read this site as you
        {app.last_used ? `, last used ${timeAgo(app.last_used)}` : ""}.
      </p>
    );
  return (
    <p role="status" className={row} data-state="not-connected">
      <CircleDashed className="h-3.5 w-3.5" aria-hidden="true" /> Not connected: Claude can&apos;t read this site yet.{" "}
      <Link href="/desk/connect-claude" onClick={onDone} className={link}>
        Connect Claude
      </Link>
    </p>
  );
}

function Body({ onDone, initial }: { onDone: () => void; initial: string }) {
  const [question, setQuestion] = useState(initial);
  // the popover opens to type a question: focus it (a ref, as the popover mounts the field on open)
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => field.current?.focus(), []);
  const prompt = () => claudePrompt(question, { title: document.title.replace(/ \| Crema$/, ""), url: window.location.href });
  const desktop = () => {
    window.location.href = `claude://claude.ai/new?q=${encodeURIComponent(prompt())}`;
    onDone();
  };
  const web = async () => {
    await navigator.clipboard.writeText(prompt());
    toast.success("Prompt copied. Paste it into Claude.");
    window.open("https://claude.ai/new", "_blank", "noopener");
    onDone();
  };
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <label htmlFor="ask-claude-q" className="flex-1 text-sm font-semibold text-[var(--ink-default)]">
          Ask in Claude
        </label>
        <button type="button" onClick={onDone} aria-label="Close" className="rounded-md p-1 text-[var(--ink-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink-default)]">
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      <textarea
        id="ask-claude-q"
        ref={field}
        rows={3}
        value={question}
        onChange={(e) => setQuestion(e.target.value)}
        placeholder="e.g. Which of these orders are late, and why?"
        className="w-full resize-y rounded-md border border-[var(--outline-default)] bg-[var(--surface-raised)] px-3 py-2 text-sm text-[var(--ink-default)]"
      />
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={!question.trim()} onClick={desktop} className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-3 py-1.5 text-sm font-medium text-[var(--accent-fg)] hover:opacity-90 disabled:opacity-50">
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" /> Open in Claude app
        </button>
        <button type="button" disabled={!question.trim()} onClick={() => void web()} className="inline-flex items-center gap-1.5 rounded-md border border-[var(--outline-default)] px-3 py-1.5 text-sm text-[var(--ink-default)] hover:bg-[var(--surface-hover)] disabled:opacity-50">
          <Copy className="h-3.5 w-3.5" aria-hidden="true" /> Copy and open claude.ai
        </button>
      </div>
      <ConnectionStatus onDone={onDone} />
    </div>
  );
}

/** `crema:ask-claude` toggles the popover; with `detail.question` (the ⌘K "Ask Claude" item) it opens with that text */
export type AskClaudeEvent = CustomEvent<{ question?: string } | null>;

/** the top-bar button, next to search; shown only where the crema app is installed */
export default function AskClaude() {
  const { installed } = useCremaApp();
  const [open, setOpen] = useState(false);
  const [initial, setInitial] = useState("");
  useEffect(() => {
    const onAsk = (e: Event) => {
      const question = (e as AskClaudeEvent).detail?.question;
      if (question != null) {
        setInitial(question);
        setOpen(true);
      } else setOpen((o) => !o);
    };
    document.addEventListener("crema:ask-claude", onAsk);
    return () => document.removeEventListener("crema:ask-claude", onAsk);
  }, []);
  if (!installed) return null;
  const onOpenChange = (o: boolean) => {
    setOpen(o);
    if (!o) setInitial("");
  };
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger
        aria-label="Ask in Claude"
        title="Ask in Claude (⌘I)"
        aria-expanded={open}
        className="inline-flex rounded-lg p-1.5 text-zinc-600 transition-colors hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
      >
        <Sparkles className="h-4 w-4" aria-hidden="true" />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[24rem] max-w-[calc(100vw-2rem)] rounded-xl max-sm:fixed max-sm:inset-x-4 max-sm:top-13 max-sm:w-auto max-sm:max-w-none">
        {open && <Body key={initial} initial={initial} onDone={() => onOpenChange(false)} />}
      </PopoverContent>
    </Popover>
  );
}
