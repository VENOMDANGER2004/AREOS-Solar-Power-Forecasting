"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { gsap } from "@/lib/gsap";
import Reveal from "@/components/ui/Reveal";
import Clock from "./Clock";
import { SLIDES } from "@/lib/slides";
import { cn } from "@/lib/cn";

const src = (i, w) => `/slides/slide-${i + 1}-${w}.webp`;

/** The group's presentation as a slide viewer: buttons, arrow keys, swipe, thumbnails, full screen. */
export default function Deck() {
  const [i, setI] = useState(0);
  const stageRef = useRef(null);
  const imgRef = useRef(null);
  const thumbsRef = useRef(null);
  const touch = useRef(null);
  const [canFullscreen, setCanFullscreen] = useState(false);
  const n = SLIDES.length;

  const go = useCallback((next) => setI(() => (next + n) % n), [n]);

  useEffect(() => {
    setCanFullscreen(Boolean(document.fullscreenEnabled));
  }, []);

  // Crossfade on change, and preload the neighbours.
  useEffect(() => {
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches && imgRef.current) {
      gsap.fromTo(imgRef.current, { opacity: 0.25, scale: 1.015 }, { opacity: 1, scale: 1, duration: 0.6, ease: "power2.out" });
    }
    [i + 1, i - 1].forEach((k) => {
      const im = new Image();
      im.src = src((k + n) % n, 1600);
    });
    // Centre the active thumbnail inside its own strip (never scrolls the page).
    const strip = thumbsRef.current;
    const el = strip?.children[i];
    if (strip && el) strip.scrollTo({ left: el.offsetLeft - (strip.clientWidth - el.clientWidth) / 2, behavior: "smooth" });
  }, [i, n]);

  const onKey = (e) => {
    if (e.key === "ArrowRight") go(i + 1);
    else if (e.key === "ArrowLeft") go(i - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(n - 1);
    else return;
    e.preventDefault();
  };

  const fullscreen = () => {
    const el = stageRef.current;
    if (document.fullscreenElement) document.exitFullscreen();
    else el?.requestFullscreen?.().catch(() => {});
  };

  return (
    <section id="slides" data-clock="14:00" tabIndex={-1} aria-labelledby="slides-title" className="section-pad relative">
      <div className="mx-auto max-w-7xl">
        <Clock time="14:00">Afternoon cloud keeps the house on hybrid for three slots</Clock>
        <div className="grid gap-6 lg:grid-cols-[1fr_1fr] lg:items-end">
          <Reveal id="slides-title" className="display-tight text-[clamp(2.25rem,5vw,4.25rem)]">
            The presentation
          </Reveal>
          <p className="measure text-base-content/80">
            The deck the team presented: the problem, the flowchart, the sensors, the model and the dataset. Use the
            arrow keys or swipe to move through it.
          </p>
        </div>

        <div
          className="mt-12"
          role="region"
          aria-roledescription="carousel"
          aria-label="Presentation slides"
          tabIndex={0}
          onKeyDown={onKey}
        >
          <div
            ref={stageRef}
            className="relative overflow-hidden rounded-box bg-black shadow-[0_30px_90px_-30px_rgb(0_0_0/0.8)] ring-1 ring-white/10 [&:fullscreen]:rounded-none"
            onTouchStart={(e) => (touch.current = e.touches[0].clientX)}
            onTouchEnd={(e) => {
              if (touch.current == null) return;
              const dx = e.changedTouches[0].clientX - touch.current;
              if (Math.abs(dx) > 40) go(dx < 0 ? i + 1 : i - 1);
              touch.current = null;
            }}
          >
            <img
              ref={imgRef}
              key={i}
              src={src(i, 1600)}
              srcSet={`${src(i, 800)} 800w, ${src(i, 1600)} 1600w`}
              sizes="(min-width: 1280px) 80rem, 100vw"
              width={1600}
              height={900}
              alt={`Slide ${i + 1} of ${n}. ${SLIDES[i]}`}
              loading="lazy"
              decoding="async"
              className="aspect-video h-auto w-full object-contain"
            />
            <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-3 bg-gradient-to-t from-black/70 to-transparent px-3 pb-3 pt-10 sm:px-5">
              <button type="button" className="btn btn-circle btn-sm sm:btn-md" onClick={() => go(i - 1)} aria-label="Previous slide">
                <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="M15 6l-6 6 6 6" />
                </svg>
              </button>
              <p className="num text-sm text-white/85" aria-live="polite">
                {i + 1} / {n}
              </p>
              <button type="button" className="btn btn-circle btn-sm sm:btn-md" onClick={() => go(i + 1)} aria-label="Next slide">
                <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="M9 6l6 6-6 6" />
                </svg>
              </button>
            </div>
          </div>

          <ol ref={thumbsRef} className="no-scrollbar relative mt-4 flex gap-3 overflow-x-auto pb-1" aria-label="All slides">
            {SLIDES.map((title, k) => (
              <li key={k} className="shrink-0">
                <button
                  type="button"
                  onClick={() => go(k)}
                  aria-current={k === i ? "true" : undefined}
                  aria-label={`Slide ${k + 1}: ${title}`}
                  className={cn(
                    "block w-32 overflow-hidden rounded-[0.5rem] ring-2 transition-[opacity,box-shadow] sm:w-40",
                    k === i ? "opacity-100 ring-sun" : "opacity-55 ring-transparent hover:opacity-90"
                  )}
                >
                  <img src={src(k, 800)} width={800} height={450} alt="" loading="lazy" decoding="async" className="h-auto w-full" />
                </button>
              </li>
            ))}
          </ol>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <a href="/AREOS-presentation.pdf" download className="btn btn-primary">
              Download the slides (PDF, 0.9 MB)
            </a>
            {canFullscreen && (
              <button type="button" onClick={fullscreen} className="btn btn-ghost border-base-content/20">
                Full screen
              </button>
            )}
            <span className="hidden text-sm text-mist sm:inline">
              <kbd className="kbd kbd-sm">←</kbd> <kbd className="kbd kbd-sm">→</kbd> to move between slides
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
