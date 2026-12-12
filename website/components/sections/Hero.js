"use client";
import { useRef } from "react";
import { gsap, SplitText, useGSAP } from "@/lib/gsap";
import TextGenerate from "@/components/ui/TextGenerate";
import { REPO_URL } from "@/lib/site";
import { HERO_DATE_LONG } from "@/lib/data";

/**
 * The opening shot. One orchestrated load sequence (letterbox, title, line, buttons, readout),
 * then the section pins while the sun comes up and the letterbox opens to full frame.
 */
export default function Hero() {
  const ref = useRef(null);

  useGSAP(
    () => {
      const bars = document.querySelector(".letterbox");
      const hud = document.querySelector(".hud");
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (reduced) {
        gsap.set(hud, { opacity: 1 });
        gsap.set(bars, { "--open": 1 });
        return;
      }

      const split = SplitText.create(".hero-title", { type: "chars", mask: "chars", aria: "auto" });
      const mobile = window.innerWidth < 640;
      gsap.set(bars, { "--bar": mobile ? "9vh" : "13vh" });

      gsap
        .timeline({ delay: 0.15 })
        .to(bars, { "--bar": mobile ? "5vh" : "8vh", duration: 1.8, ease: "expo.inOut" }, 0)
        .from(split.chars, { yPercent: 118, duration: 1.4, stagger: 0.07, ease: "expo.out" }, 0.35)
        .from(".hero-sub", { opacity: 0, y: 14, duration: 1 }, 1.0)
        .from(".hero-cta > *", { opacity: 0, y: 12, stagger: 0.08, duration: 0.8 }, 1.9)
        .from(".hero-note", { opacity: 0, duration: 1 }, 2.2)
        .to(hud, { opacity: 1, duration: 1 }, 2.2);

      gsap
        .timeline({
          scrollTrigger: { trigger: ref.current, start: "top top", end: "+=95%", scrub: 0.6, pin: true },
        })
        .fromTo(bars, { "--open": 0 }, { "--open": 1, ease: "none" }, 0)
        .to(".hero-copy", { yPercent: -18, opacity: 0, ease: "power1.in" }, 0.15)
        .to(".hero-title", { yPercent: -10, scale: 0.94, opacity: 0.0, ease: "power1.in", transformOrigin: "0% 100%" }, 0.3);

      return () => split.revert();
    },
    { scope: ref }
  );

  return (
    <section
      ref={ref}
      id="top"
      data-clock="05:15"
      tabIndex={-1}
      aria-labelledby="hero-title"
      className="relative flex h-[100svh] min-h-[560px] flex-col justify-end overflow-hidden px-[clamp(1.25rem,5vw,4rem)] pb-[calc(5vh+6rem)] sm:pb-[calc(8vh+8.5rem)]"
    >
      <div className="relative max-w-6xl">
        <h1
          id="hero-title"
          className="hero-title display whitespace-nowrap text-[clamp(3.75rem,16vw,15rem)] leading-[0.8] tracking-[-0.04em] text-base-content"
        >
          AREOS
        </h1>
        <div className="hero-copy mt-6 grid gap-6 sm:mt-8 lg:grid-cols-[1.15fr_1fr] lg:items-end lg:gap-16">
          <div>
            <p className="hero-sub display-tight text-[clamp(1.125rem,2.2vw,1.625rem)] text-base-content/90">
              AI-based Renewable Energy Optimization System
            </p>
            <TextGenerate delay={1.3} className="measure mt-3 text-base-content/80">
              It reads the sky, predicts what a solar plant will produce, and decides where a home should draw its power
              from, every 15 minutes, on a small ESP32 board.
            </TextGenerate>
            <div className="hero-cta mt-6 flex flex-wrap gap-3">
              <a href="#goal" className="btn btn-primary">
                Start the day
              </a>
              <a href={REPO_URL} target="_blank" rel="noreferrer" className="btn btn-ghost border-base-content/25">
                Read the code
              </a>
            </div>
          </div>
          <p className="hero-note max-w-[42ch] text-sm leading-relaxed text-mist lg:justify-self-end">
            Scrolling moves you through {HERO_DATE_LONG} at the plant. The readout in the corner
            shows its real output and AREOS&apos;s prediction for each 15-minute slot. The model never saw this day
            while it was being trained.
          </p>
        </div>
      </div>
    </section>
  );
}
