"use client";
import { useEffect } from "react";

export default function PanelError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <div role="alert" className="panel mx-auto mt-10 max-w-md text-center">
      <h1 className="text-2xl font-semibold">This page did not load</h1>
      <p className="mt-2 text-muted">The signal may have dropped. Your work on other pages is safe. Try again in a moment.</p>
      <button className="btn btn-primary mt-5" onClick={() => reset()}>Try again</button>
      <p className="mt-4 text-sm"><a className="font-semibold text-deep underline" href="/admin/scanner">Open the scanner</a></p>
    </div>
  );
}
