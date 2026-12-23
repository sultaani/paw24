export default function Loading() {
  return (
    <div role="status" aria-label="Loading" className="animate-pulse space-y-4">
      <div className="h-9 w-2/3 rounded-xl bg-lilac" />
      <div className="h-4 w-1/2 rounded-lg bg-lilac/70" />
      <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4"><div className="h-24 rounded-3xl bg-lilac/70" /><div className="h-24 rounded-3xl bg-lilac/70" /><div className="h-24 rounded-3xl bg-lilac/70" /><div className="h-24 rounded-3xl bg-lilac/70" /></div>
      <div className="h-64 rounded-3xl bg-lilac/50" />
    </div>
  );
}
