"use client";

/** ? (Shift+/) or Help → Keyboard shortcuts — the shortcuts active on this page (Desk's "Keyboard Shortcuts" dialog). */
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/shadcn/dialog";
import { formatKeys, useRegisteredShortcuts } from "@/lib/shortcuts";

export default function ShortcutsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const shortcuts = useRegisteredShortcuts();
  const groups = ["Form", "Grid", "List", "Global"].map((g) => ({ g, items: shortcuts.filter((s) => s.group === g) })).filter((x) => x.items.length);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription>The keys that work on this page. Press ? anywhere outside a text field to see them again.</DialogDescription>
        </DialogHeader>
        <div className="max-h-[70vh] space-y-5 overflow-y-auto pr-1">
          {groups.map(({ g, items }) => (
            <section key={g}>
              <h3 className="mb-2 text-xs font-medium text-ink-muted">{g}</h3>
              <ul className="divide-y divide-outline">
                {items.map((s) => (
                  <li key={`${s.keys}:${s.description}`} className="flex items-center gap-3 py-1.5 text-sm">
                    <span className="flex-1 text-zinc-700 dark:text-zinc-200">{s.description}</span>
                    <kbd className="rounded border border-outline-strong bg-zinc-50 px-1.5 py-0.5 font-sans text-xs text-ink-muted dark:bg-zinc-800">{formatKeys(s.keys)}</kbd>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
