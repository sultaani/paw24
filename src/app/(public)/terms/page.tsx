import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";
export const metadata = { title: "Terms and ticket use" };

export default async function Page() {
  const s = await getSettings();
  const text = (s.terms || "").split(/\n{2,}/).filter(Boolean);
  return (
    <div className="mx-auto max-w-2xl px-4 pb-8 pt-12 sm:px-6">
      <h1 className="text-4xl font-semibold sm:text-5xl">Terms and ticket use</h1>
      <div className="mt-6 space-y-4 text-lg leading-relaxed text-ink/85">
        {text.length ? text.map((t, i) => <p key={i} className="whitespace-pre-line text-pretty">{t}</p>) : <p className="text-muted">Nothing published yet.</p>}
      </div>
    </div>
  );
}
