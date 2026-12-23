"use client";
import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { ImagePlus, Loader2, Menu, X } from "lucide-react";
import type { R } from "@/app/admin/actions";

type ActionFn = (fd: FormData) => Promise<R>;

export function ActionForm({
  action, children, submit, confirm, className = "", resetOnSuccess, submitClass = "btn btn-primary", hideSubmit, onDone,
}: {
  action: ActionFn; children?: React.ReactNode; submit?: string; confirm?: string; className?: string; resetOnSuccess?: boolean;
  submitClass?: string; hideSubmit?: boolean; onDone?: (r: R) => void;
}) {
  const router = useRouter();
  const ref = useRef<HTMLFormElement>(null);
  const [pending, start] = useTransition();
  const [res, setRes] = useState<R | null>(null);
  return (
    <form
      ref={ref}
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        if (confirm && !window.confirm(confirm)) return;
        const fd = new FormData(e.currentTarget);
        setRes(null);
        start(async () => {
          let r: R;
          try {
            r = await action(fd);
          } catch {
            // Dropped connection: show a message instead of replacing the page with an error screen.
            r = { ok: false, error: "No connection. Nothing was saved. Check your signal and press the button again." };
          }
          setRes(r);
          onDone?.(r);
          if (r?.ok) { if (resetOnSuccess) ref.current?.reset(); router.refresh(); }
        });
      }}
    >
      {children}
      {!hideSubmit && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button type="submit" disabled={pending} className={submitClass}>
            {pending && <Loader2 size={16} className="animate-spin" aria-hidden />} {pending ? "Working…" : submit || "Save"}
          </button>
        </div>
      )}
      <div aria-live="polite">
        {res?.error && <p role="alert" className="mt-3 rounded-xl bg-[#FBEFF2] px-4 py-3 text-sm font-semibold text-burgundy">{res.error}</p>}
        {res?.ok && res.message && <p role="status" className="mt-3 rounded-xl bg-[#E9F7EE] px-4 py-3 text-sm font-semibold text-[#14663a]">{res.message}</p>}
      </div>
    </form>
  );
}

/** A single button that posts hidden fields to an action. */
export function ActionButton({
  action, fields, label, confirm, className = "btn btn-ghost btn-sm", doneLabel,
}: { action: ActionFn; fields: Record<string, string | number>; label: string; confirm?: string; className?: string; doneLabel?: string }) {
  return (
    <ActionForm action={action} confirm={confirm} className="inline-block" hideSubmit>
      {Object.entries(fields).map(([k, v]) => <input key={k} type="hidden" name={k} value={String(v)} />)}
      <SubmitOnly label={label} className={className} />
    </ActionForm>
  );
}
function SubmitOnly({ label, className }: { label: string; className: string }) {
  return <button type="submit" className={className}>{label}</button>;
}

export function ImageField({ name, defaultValue = "", label = "Image", hint }: { name: string; defaultValue?: string; label?: string; hint?: string }) {
  const [url, setUrl] = useState(defaultValue);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function shrink(file: File): Promise<Blob> {
    if (!file.type.startsWith("image/") || file.type === "image/gif") return file;
    try {
      const bmp = await createImageBitmap(file);
      const scale = Math.min(1, 1920 / Math.max(bmp.width, bmp.height));
      const c = document.createElement("canvas");
      c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
      c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
      const blob: Blob | null = await new Promise((res) => c.toBlob(res, "image/webp", 0.86));
      return blob && blob.size < file.size ? blob : file;
    } catch { return file; }
  }

  async function onFile(file?: File) {
    if (!file) return;
    setErr(""); setBusy(true);
    try {
      const blob = await shrink(file);
      if (blob.size > 4 * 1024 * 1024) throw new Error("That image is too large. Use one under 4 MB.");
      const fd = new FormData();
      fd.set("file", blob, file.name);
      const r = await fetch("/api/admin/media", { method: "POST", body: fd });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "Upload failed.");
      setUrl(d.url);
    } catch (e: any) { setErr(e.message || "Upload failed."); }
    setBusy(false);
  }

  return (
    <div>
      <span className="field-label">{label}</span>
      <input type="hidden" name={name} value={url} />
      <div className="flex items-center gap-4">
        <div className="grid h-24 w-36 shrink-0 place-items-center overflow-hidden rounded-2xl border border-line bg-lilac">
          {url ? <img src={url} alt="Preview" className="h-full w-full object-cover" /> : <ImagePlus className="text-muted" aria-hidden />}
        </div>
        <div>
          <label className="btn btn-ghost btn-sm cursor-pointer">
            {busy ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <ImagePlus size={16} aria-hidden />} {url ? "Replace image" : "Upload image"}
            <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="sr-only" disabled={busy} onChange={(e) => onFile(e.target.files?.[0])} />
          </label>
          {url && <button type="button" className="ml-2 text-sm font-semibold text-burgundy underline" onClick={() => setUrl("")}>Remove</button>}
          <p className="field-hint">{hint || "JPG, PNG or WebP. Large photos are resized automatically."}</p>
          {err && <p className="error-text">{err}</p>}
        </div>
      </div>
    </div>
  );
}

export type NavItem = { href: string; label: string; icon: React.ReactNode };

export function AdminNav({ items, user, footer, children }: { items: NavItem[]; user: { name: string; role: string }; footer: React.ReactNode; children: React.ReactNode }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const active = (href: string) => (href === "/admin" ? path === "/admin" : path === href || path.startsWith(href + "/"));
  const list = (
    <nav aria-label="Admin" className="flex flex-col gap-1">
      {items.map((it) => (
        <Link key={it.href} href={it.href} onClick={() => setOpen(false)} aria-current={active(it.href) ? "page" : undefined}
          className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-[15px] font-medium transition-colors ${active(it.href) ? "bg-plum text-white" : "text-ink hover:bg-lilac"}`}>
          <span aria-hidden>{it.icon}</span>{it.label}
        </Link>
      ))}
    </nav>
  );
  return (
    <div className="admin-ui min-h-screen lg:grid lg:grid-cols-[260px_minmax(0,1fr)]">
      <aside className="hidden border-r border-line bg-white p-4 lg:block">
        <div className="sticky top-4 flex max-h-[calc(100vh-2rem)] flex-col">
          <p className="px-3 pb-4 font-display text-xl font-semibold text-deep">Pleasant Art World</p>
          <div className="min-h-0 flex-1 overflow-y-auto">{list}</div>
          <div className="mt-4 border-t border-line pt-4 text-sm"><p className="px-3 font-semibold">{user.name}</p><p className="px-3 text-muted">{user.role}</p></div>
          <div className="mt-2 px-1">{footer}</div>
        </div>
      </aside>
      <div className="min-w-0">
        <div className="lg:hidden">
          <div className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-white px-4 py-3">
            <p className="font-display text-lg font-semibold text-deep">Admin</p>
            <button className="btn btn-ghost btn-sm" onClick={() => setOpen(!open)} aria-expanded={open} aria-label="Menu">{open ? <X size={18} /> : <Menu size={18} />}</button>
          </div>
          {open && <div className="border-b border-line bg-white p-3">{list}<div className="mt-3 border-t border-line pt-3 text-sm"><p className="px-3 font-semibold">{user.name}</p><div className="px-1 pt-2">{footer}</div></div></div>}
        </div>
        <main className="mx-auto max-w-6xl p-4 pb-16 sm:p-8">{children}</main>
      </div>
    </div>
  );
}
