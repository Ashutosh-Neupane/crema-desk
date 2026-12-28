"use client";

/**
 * Form sidebar (Desk: frappe/public/js/frappe/form/sidebar/*): assignments, attachments, tags,
 * shared with, follow and like — each one editable like Desk.
 *   assign_to.add / remove · upload_file / form.utils.remove_attach · tag.add_tag / remove_tag
 *   share.add / set_permission · document_follow.update_follow · like.toggle_like
 */
import { useRef, useState } from "react";
import { toast } from "sonner";
import { ExternalLink, Eye, EyeOff, Heart, Loader2, Paperclip, Plus, Share2, Tag, UserPlus, X } from "lucide-react";
import { deskCall, type Doc, type DocInfo } from "@/lib/frappe/form";
import { fileNameFromUrl, uploadFile } from "@/lib/frappe/upload";
import { timeAgo } from "@/lib/list/format";
import LinkInput from "@/components/list/LinkInput";
import type { UserAction } from "@/lib/form/FormController";

/** one group of the sidebar: flat, divided from the one above by a rule (Desk form/sidebar), not a box each */
const card = "border-t border-[var(--border-color)] pt-3 first:border-t-0 first:pt-0";
const head = "flex items-center gap-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-400";
const addBtn = "ml-auto rounded p-0.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200";
const NO_FOLLOW = new Set(["Communication", "ToDo", "Email Unsubscribe", "File", "Comment", "Email Account", "Email Domain"]);
const chipX = "rounded-full p-0.5 text-zinc-500 hover:bg-zinc-200 hover:text-zinc-700 dark:hover:bg-zinc-700";
const toggleBtn = "items-center gap-1.5 rounded-md px-2 py-1 text-xs text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-50 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100";

type Adding = null | "assign" | "tag" | "share";
/** run a sidebar call, toast, then reload the doc + docinfo */
type Act = (key: string, fn: () => Promise<unknown>, ok?: string) => Promise<void>;

interface SectionProps {
  dt: string;
  dn: string;
  canWrite: boolean;
  act: Act;
}
interface AddableProps extends SectionProps {
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
}

function likedByOf(doc: Doc): string[] {
  try {
    return doc._liked_by ? (JSON.parse(String(doc._liked_by)) as string[]) : [];
  } catch {
    return [];
  }
}

export default function FormSidebar({
  doc,
  docinfo,
  user,
  canWrite,
  trackChanges,
  onChanged,
  userActions = [],
}: {
  /** frm.add_web_link / frm.sidebar.add_user_action rows */
  userActions?: UserAction[];
  doc: Doc;
  docinfo: DocInfo;
  user?: string;
  canWrite: boolean;
  /** DocType tracks changes — Frappe only allows following those */
  trackChanges?: boolean;
  /** reload doc + docinfo after a change */
  onChanged: () => Promise<unknown> | void;
}) {
  const dt = doc.doctype;
  const dn = doc.name;
  const [busy, setBusy] = useState<string | null>(null);
  const [adding, setAdding] = useState<Adding>(null);

  const act: Act = async (key, fn, ok) => {
    setBusy(key);
    try {
      await fn();
      if (ok) toast.success(ok);
      await onChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Action failed", { duration: 8000 });
    } finally {
      setBusy(null);
    }
  };
  const base = { dt, dn, canWrite, act };
  const addable = (k: Exclude<Adding, null>) => ({ ...base, open: adding === k, onOpen: () => setAdding(adding === k ? null : k), onClose: () => setAdding(null) });
  const tags = String(doc._user_tags || docinfo.tags || "")
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);

  return (
    <aside className="space-y-stack text-sm" aria-label="Document sidebar">
      <UserActions actions={userActions} />
      <Assignments {...addable("assign")} assignments={(docinfo.assignments ?? []) as AssignmentRow[]} />
      <Attachments {...base} busy={busy === "attach"} attachments={(docinfo.attachments ?? []) as AttachmentRow[]} />
      <Tags {...addable("tag")} tags={tags} />
      <SharedWith {...addable("share")} shared={(docinfo.shared ?? []) as ShareRow[]} />
      <FollowLike
        {...base}
        busy={busy}
        user={user}
        likedBy={likedByOf(doc)}
        following={!!docinfo.is_document_followed}
        // Frappe's _follow_document refuses these (document_follow.py); Desk hides the control
        canFollow={!!trackChanges && user !== "Administrator" && !NO_FOLLOW.has(dt)}
      />
      <div className={`${card} space-y-1 text-xs text-zinc-500`}>
        <p>
          Created by <b className="font-medium text-zinc-700 dark:text-zinc-300">{String(doc.owner ?? "")}</b> · {timeAgo(doc.creation)}
        </p>
        <p>
          Updated by <b className="font-medium text-zinc-700 dark:text-zinc-300">{String(doc.modified_by ?? "")}</b> · {timeAgo(doc.modified)}
        </p>
      </div>
    </aside>
  );
}

/** form_sidebar.js user actions: each a link with the external-link mark ("See on Website") */
function UserActions({ actions }: { actions: UserAction[] }) {
  if (!actions.length) return null;
  const cls = "flex w-full items-center gap-1.5 rounded-md px-1 py-0.5 text-left text-xs text-ink-muted hover:bg-surface-hover hover:text-ink";
  return (
    <div className={`${card} space-y-0.5`}>
      {actions.map((a) =>
        a.href ? (
          <a key={`${a.label}|${a.href}`} href={a.href} target={a.newTab ? "_blank" : undefined} rel={a.newTab ? "noopener noreferrer" : undefined} onClick={() => a.onClick?.()} className={cls}>
            <span className="truncate">{a.label}</span>
            <ExternalLink className="ml-auto h-3 w-3 shrink-0" aria-hidden />
          </a>
        ) : (
          <button key={a.label} type="button" onClick={() => a.onClick?.()} className={cls}>
            <span className="truncate">{a.label}</span>
            <ExternalLink className="ml-auto h-3 w-3 shrink-0" aria-hidden />
          </button>
        ),
      )}
    </div>
  );
}

/** the group's label row; an empty group says so on this row ("Assigned to · Nobody") instead of a line of its own */
function SectionHead({ icon, title, addLabel, onAdd, empty, children }: { icon: React.ReactNode; title: string; addLabel?: string; onAdd?: () => void; empty?: string; children?: React.ReactNode }) {
  return (
    <h3 className={`${head} ${empty ? "" : "mb-2"}`}>
      {icon} {title}
      {empty && <span className="font-normal text-zinc-500">· {empty}</span>}
      {children}
      {onAdd && (
        <button type="button" className={addBtn} aria-label={addLabel} onClick={onAdd}>
          <Plus className="h-3.5 w-3.5" aria-hidden />
        </button>
      )}
    </h3>
  );
}

function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className={chipX} aria-label={label} onClick={onClick}>
      <X className="h-3 w-3" aria-hidden />
    </button>
  );
}

type AssignmentRow = { name?: string; owner?: string; allocated_to?: string };

function Assignments({ dt, dn, canWrite, act, open, onOpen, onClose, assignments }: AddableProps & { assignments: AssignmentRow[] }) {
  return (
    <section className={card} aria-label="Assigned to">
      <SectionHead icon={<UserPlus className="h-3.5 w-3.5" aria-hidden />} title="Assigned to" empty={assignments.length ? undefined : "Nobody"} addLabel="Add assignment" onAdd={canWrite ? onOpen : undefined} />
      {open && (
        <LinkInput
          doctype="User"
          value=""
          autoFocus
          placeholder="Assign to user"
          getQuery={() => ({ filters: { enabled: 1, user_type: "System User" } })}
          onChange={(u) => {
            if (!u) return;
            onClose();
            void act("assign", () => deskCall("frappe.desk.form.assign_to.add", { doctype: dt, name: dn, assign_to: JSON.stringify([u]) }), `Assigned to ${u}`);
          }}
          className="mb-2 [&_input]:h-8 [&_input]:w-full"
        />
      )}
      {assignments.length ? (
        <ul className="space-y-1">
          {assignments.map((a) => {
            const who = String(a.owner ?? a.allocated_to ?? a.name);
            return (
              <li key={String(a.name)} className="flex items-center gap-2">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-zinc-200 text-[10px] font-medium uppercase dark:bg-zinc-700">{who.charAt(0)}</span>
                <span className="min-w-0 flex-1 truncate text-zinc-700 dark:text-zinc-200">{who}</span>
                {canWrite && <RemoveButton label={`Remove assignment ${who}`} onClick={() => void act(`un-${who}`, () => deskCall("frappe.desk.form.assign_to.remove", { doctype: dt, name: dn, assign_to: who }))} />}
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}

type AttachmentRow = { name: string; file_url?: string; file_name?: string; is_private?: number };

function Attachments({ dt, dn, canWrite, act, busy, attachments }: SectionProps & { busy: boolean; attachments: AttachmentRow[] }) {
  const fileInput = useRef<HTMLInputElement>(null);
  return (
    <section className={card} aria-label="Attachments">
      <SectionHead icon={<Paperclip className="h-3.5 w-3.5" aria-hidden />} title="Attachments" empty={attachments.length ? undefined : "None"} addLabel="Attach a file" onAdd={canWrite ? () => fileInput.current?.click() : undefined}>
        {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />}
      </SectionHead>
      <input
        ref={fileInput}
        type="file"
        className="sr-only"
        aria-label="Attachment file"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void act("attach", () => uploadFile(f, { doctype: dt, docname: dn, is_private: true }), `Attached ${f.name}`);
        }}
      />
      {attachments.length ? (
        <ul className="space-y-1">
          {attachments.map((a) => (
            <li key={a.name} className="flex items-center gap-2">
              <a href={String(a.file_url)} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1 truncate text-zinc-700 hover:underline dark:text-zinc-200">
                {a.file_name ?? fileNameFromUrl(String(a.file_url ?? a.name))}
              </a>
              {canWrite && <RemoveButton label={`Remove attachment ${a.file_name ?? a.name}`} onClick={() => void act(`rm-${a.name}`, () => deskCall("frappe.desk.form.utils.remove_attach", { fid: a.name, dt, dn }))} />}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function Tags({ dt, dn, canWrite, act, open, onOpen, onClose, tags }: AddableProps & { tags: string[] }) {
  const [tagText, setTagText] = useState("");
  return (
    <section className={card} aria-label="Tags">
      <SectionHead icon={<Tag className="h-3.5 w-3.5" aria-hidden />} title="Tags" empty={tags.length ? undefined : "No tags"} addLabel="Add tag" onAdd={canWrite ? onOpen : undefined} />
      {open && (
        <input
          autoFocus
          value={tagText}
          onChange={(e) => setTagText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") onClose();
            if (e.key === "Enter" && tagText.trim()) {
              const t = tagText.trim();
              setTagText("");
              onClose();
              void act("tag", () => deskCall("frappe.desk.doctype.tag.tag.add_tag", { tag: t, dt, dn }));
            }
          }}
          placeholder="Tag name, Enter to add"
          aria-label="New tag"
          className="mb-2 h-8 w-full rounded-md border border-zinc-200 bg-white px-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
        />
      )}
      {tags.length ? (
        <div className="flex flex-wrap gap-1">
          {tags.map((t) => (
            <span key={t} className="inline-flex items-center gap-0.5 rounded-full bg-zinc-100 py-0.5 pl-2 pr-1 text-xs text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
              {t}
              {canWrite && <RemoveButton label={`Remove tag ${t}`} onClick={() => void act(`untag-${t}`, () => deskCall("frappe.desk.doctype.tag.tag.remove_tag", { tag: t, dt, dn }))} />}
            </span>
          ))}
        </div>
      ) : null}
    </section>
  );
}

type ShareRow = { user?: string; everyone?: number; read?: number; write?: number; share?: number };

function SharedWith({ dt, dn, canWrite, act, open, onOpen, onClose, shared }: AddableProps & { shared: ShareRow[] }) {
  const unshare = (s: ShareRow, who: string) =>
    void act(`unshare-${who}`, () =>
      deskCall("frappe.share.set_permission", { doctype: dt, name: dn, user: s.everyone ? null : s.user, permission_to: "read", value: 0, everyone: s.everyone ? 1 : 0 }),
    );
  return (
    <section className={card} aria-label="Shared with">
      <SectionHead icon={<Share2 className="h-3.5 w-3.5" aria-hidden />} title="Shared with" empty={shared.length ? undefined : "Not shared"} addLabel="Share" onAdd={canWrite ? onOpen : undefined} />
      {open && (
        <LinkInput
          doctype="User"
          value=""
          autoFocus
          placeholder="Share with user"
          onChange={(u) => {
            if (!u) return;
            onClose();
            void act("share", () => deskCall("frappe.share.add", { doctype: dt, name: dn, user: u, read: 1 }), `Shared with ${u}`);
          }}
          className="mb-2 [&_input]:h-8 [&_input]:w-full"
        />
      )}
      {shared.length ? (
        <ul className="space-y-1">
          {shared.map((s) => {
            const who = s.everyone ? "Everyone" : String(s.user);
            return (
              <li key={who} className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-zinc-700 dark:text-zinc-200">{who}</span>
                <span className="text-xs text-zinc-500">{s.write ? "can edit" : "can view"}</span>
                {canWrite && <RemoveButton label={`Stop sharing with ${who}`} onClick={() => unshare(s, who)} />}
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}

function FollowLike({ dt, dn, act, busy, user, likedBy, following, canFollow }: SectionProps & { busy: string | null; user?: string; likedBy: string[]; following: boolean; canFollow: boolean }) {
  const liked = !!user && likedBy.includes(user);
  return (
    <div className={`${card} flex gap-1`}>
      {canFollow && (
        <button
          type="button"
          aria-pressed={following}
          disabled={busy === "follow"}
          onClick={() =>
            void act(
              "follow",
              () => deskCall("frappe.desk.form.document_follow.update_follow", { doctype: dt, doc_name: dn, following: !following }),
              following ? "Unfollowed" : "Following — you'll get email updates",
            )
          }
          className={`inline-flex ${toggleBtn}`}
        >
          {following ? <EyeOff className="h-3.5 w-3.5" aria-hidden /> : <Eye className="h-3.5 w-3.5" aria-hidden />}
          {following ? "Unfollow" : "Follow"}
        </button>
      )}
      <button
        type="button"
        aria-pressed={liked}
        aria-label={liked ? "Unlike" : "Like"}
        disabled={busy === "like"}
        onClick={() => void act("like", () => deskCall("frappe.desk.like.toggle_like", { doctype: dt, name: dn, add: liked ? "No" : "Yes" }))}
        className={`inline-flex ${toggleBtn}`}
      >
        <Heart className={`h-3.5 w-3.5 ${liked ? "fill-red-500 text-red-500" : ""}`} aria-hidden />
        {likedBy.length || ""}
      </button>
    </div>
  );
}
