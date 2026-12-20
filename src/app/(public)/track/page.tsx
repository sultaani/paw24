import { Suspense } from "react";
import { TrackClient } from "./track-client";

export const metadata = { title: "Track your ticket" };

export default function TrackPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 pb-8 pt-10 sm:px-6">
      <h1 className="text-4xl font-semibold sm:text-5xl">Track your ticket</h1>
      <p className="mt-3 max-w-xl text-lg text-muted text-pretty">Enter your order code and the phone number or email you registered with to see your order status and download your tickets.</p>
      <Suspense fallback={null}><TrackClient /></Suspense>
    </div>
  );
}
