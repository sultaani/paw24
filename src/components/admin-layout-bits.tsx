export function PageHeader({ title, sub, actions }: { title: string; sub?: string; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-3xl font-semibold sm:text-4xl">{title}</h1>
        {sub && <p className="mt-1 max-w-2xl text-muted">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ title, sub, children, id, className = "" }: { title?: string; sub?: string; children: React.ReactNode; id?: string; className?: string }) {
  return (
    <section id={id} className={`panel scroll-mt-24 ${className}`}>
      {title && <h2 className="text-xl font-semibold">{title}</h2>}
      {sub && <p className="mt-1 text-sm text-muted">{sub}</p>}
      <div className={title ? "mt-4" : ""}>{children}</div>
    </section>
  );
}

export function Field({ label, hint, children, className = "" }: { label: string; hint?: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint block">{hint}</span>}
    </label>
  );
}

export function Stat({ label, value, sub, tone = "default" }: { label: string; value: React.ReactNode; sub?: string; tone?: "default" | "good" | "warn" }) {
  const c = tone === "good" ? "text-[#14663a]" : tone === "warn" ? "text-burgundy" : "text-deep";
  return (
    <div className="rounded-2xl border border-line bg-white p-4 sm:p-5">
      <p className="text-[13px] text-muted sm:text-sm">{label}</p>
      <p className={`mt-1 font-display text-2xl sm:text-3xl font-semibold ${c}`}>{value}</p>
      {sub && <p className="mt-1 text-xs text-muted">{sub}</p>}
    </div>
  );
}

export const th = "px-4 py-3 text-left text-xs font-semibold text-muted whitespace-nowrap";
export const td = "px-4 py-3 text-sm align-top";
