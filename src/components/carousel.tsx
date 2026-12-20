"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";

export type Slide = { id: number; image_url: string; alt: string; caption: string; cta_label: string; cta_href: string };

export function Carousel({ slides, intervalSec, children }: { slides: Slide[]; intervalSec: number; children?: React.ReactNode }) {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reduced, setReduced] = useState(false);
  const hover = useRef(false);
  const touchX = useRef<number | null>(null);
  const n = slides.length;

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const on = () => setReduced(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);

  const go = useCallback((d: number) => setI((x) => (x + d + n) % n), [n]);

  useEffect(() => {
    if (n < 2 || paused || reduced) return;
    const t = setInterval(() => { if (!hover.current) go(1); }, Math.max(3, intervalSec) * 1000);
    return () => clearInterval(t);
  }, [n, paused, reduced, intervalSec, go]);

  if (n === 0) {
    return <div className="relative aspect-[4/5] overflow-hidden rounded-[2rem] bg-deep sm:aspect-[16/8]">{children}</div>;
  }

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Activities at the event"
      className="relative isolate aspect-[4/5] overflow-hidden rounded-[2rem] bg-deep sm:aspect-[16/8] lg:aspect-[16/7]"
      onMouseEnter={() => (hover.current = true)}
      onMouseLeave={() => (hover.current = false)}
      onTouchStart={(e) => (touchX.current = e.touches[0].clientX)}
      onTouchEnd={(e) => {
        if (touchX.current == null) return;
        const dx = e.changedTouches[0].clientX - touchX.current;
        if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1);
        touchX.current = null;
      }}
    >
      {slides.map((s, idx) => (
        <div key={s.id} role="group" aria-roledescription="slide" aria-label={`${idx + 1} of ${n}`} aria-hidden={idx !== i}
          className={`absolute inset-0 transition-opacity duration-700 ${idx === i ? "opacity-100" : "pointer-events-none opacity-0"}`}>
          <img
            src={s.image_url} alt={s.alt || s.caption || ""} className="h-full w-full object-cover"
            loading={idx === 0 ? "eager" : "lazy"} fetchPriority={idx === 0 ? "high" : "auto"} decoding="async"
            onError={(e) => { const el = e.currentTarget; if (!el.src.endsWith("/slides/fallback.svg")) el.src = "/slides/fallback.svg"; }}
          />
        </div>
      ))}
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_top,rgba(33,16,38,.88)_0%,rgba(33,16,38,.45)_45%,rgba(33,16,38,.1)_100%)] sm:bg-[linear-gradient(to_right,rgba(33,16,38,.82)_0%,rgba(33,16,38,.45)_48%,rgba(33,16,38,0)_80%)]" />

      <div className="absolute inset-0 flex flex-col justify-end p-6 pb-14 sm:justify-center sm:p-12 lg:p-16">{children}</div>

      {n > 1 && (
        <>
          <div className="absolute right-4 top-4 flex items-center gap-1.5 sm:bottom-6 sm:right-8 sm:top-auto sm:gap-2">
            <button onClick={() => go(-1)} aria-label="Previous slide" className="grid h-9 w-9 sm:h-10 sm:w-10 place-items-center rounded-full bg-white/90 text-deep hover:bg-white"><ChevronLeft size={20} /></button>
            <button onClick={() => setPaused((p) => !p)} aria-label={paused ? "Play slideshow" : "Pause slideshow"} className="grid h-9 w-9 sm:h-10 sm:w-10 place-items-center rounded-full bg-white/90 text-deep hover:bg-white">{paused ? <Play size={16} /> : <Pause size={16} />}</button>
            <button onClick={() => go(1)} aria-label="Next slide" className="grid h-9 w-9 sm:h-10 sm:w-10 place-items-center rounded-full bg-white/90 text-deep hover:bg-white"><ChevronRight size={20} /></button>
          </div>
          <div className="absolute left-6 top-5 hidden items-center gap-1.5 sm:flex" role="tablist" aria-label="Choose slide">
            {slides.map((s, idx) => (
              <button key={s.id} role="tab" aria-selected={idx === i} aria-label={`Slide ${idx + 1}`} onClick={() => setI(idx)}
                className={`h-2 rounded-full transition-all ${idx === i ? "w-8 bg-white" : "w-2 bg-white/50 hover:bg-white/80"}`} />
            ))}
          </div>
        </>
      )}
      <p className="sr-only" aria-live="polite">{slides[i]?.caption}</p>
      {slides[i]?.caption && (
        <div className="absolute left-4 top-4 max-w-[calc(100%-10.5rem)] sm:hidden">
          <span className="block truncate rounded-full bg-white/90 px-3 py-2 text-xs font-semibold text-deep">{slides[i].caption}</span>
        </div>
      )}
      {slides[i]?.caption && (
        <div className="absolute bottom-6 left-6 hidden max-w-[40%] sm:bottom-6 sm:left-12 sm:block lg:left-16">
          <span className="rounded-full bg-white/90 px-4 py-2 text-sm font-semibold text-deep">{slides[i].caption}</span>
          {slides[i].cta_label && slides[i].cta_href && (
            <a href={slides[i].cta_href} className="ml-3 text-sm font-semibold text-white underline decoration-blush underline-offset-4">{slides[i].cta_label}</a>
          )}
        </div>
      )}
    </section>
  );
}
