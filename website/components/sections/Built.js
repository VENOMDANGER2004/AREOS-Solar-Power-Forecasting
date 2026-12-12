"use client";
import { useRef, useState } from "react";
import { gsap, useGSAP } from "@/lib/gsap";
import Reveal from "@/components/ui/Reveal";
import TracingBeam from "@/components/ui/TracingBeam";
import TiltCard from "@/components/ui/TiltCard";
import Clock from "./Clock";
import { STEPS } from "@/lib/build";
import sizes from "@/lib/data/figure-sizes.json";
import { NOTEBOOK_URL } from "@/lib/site";

function Figure({ step, onOpen }) {
  const [w, h] = sizes[step.figure];
  return (
    <button
      type="button"
      onClick={() => onOpen(step)}
      className="group block w-full overflow-hidden rounded-[0.625rem] bg-white text-left ring-1 ring-black/5 lg:h-[min(36vh,320px)]"
      aria-label={`Enlarge figure: ${step.alt}`}
    >
      <img
        src={`/figures/${step.figure}-720.webp`}
        srcSet={`/figures/${step.figure}-720.webp 720w, /figures/${step.figure}-1400.webp 1400w`}
        sizes="(min-width: 1024px) 34rem, 92vw"
        width={w}
        height={h}
        alt={step.alt}
        loading="lazy"
        decoding="async"
        className="h-auto w-full transition-transform duration-700 ease-[var(--ease-film)] group-hover:scale-[1.02] lg:h-full lg:object-contain"
      />
    </button>
  );
}

/**
 * The pipeline as a film strip. On wide screens the section pins and the strip slides sideways
 * with the scroll; on phones it is a vertical list with a tracing beam down the side.
 */
export default function Built() {
  const ref = useRef(null);
  const dialogRef = useRef(null);
  const [open, setOpen] = useState(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(min-width: 1024px) and (prefers-reduced-motion: no-preference)", () => {
        const track = ref.current.querySelector(".strip");
        const distance = () => Math.max(0, track.scrollWidth - window.innerWidth + 64);
        gsap.to(track, {
          x: () => -distance(),
          ease: "none",
          scrollTrigger: {
            trigger: ref.current,
            start: "top top",
            end: () => `+=${distance()}`,
            pin: true,
            scrub: 0.8,
            invalidateOnRefresh: true,
            anticipatePin: 1,
          },
        });
        gsap.to(".strip-progress", {
          scaleX: 1,
          ease: "none",
          scrollTrigger: {
            trigger: ref.current,
            start: "top top",
            end: () => `+=${distance()}`,
            scrub: true,
            invalidateOnRefresh: true,
          },
        });
      });
      return () => mm.revert();
    },
    { scope: ref }
  );

  const openFigure = (step) => {
    setOpen(step);
    dialogRef.current?.showModal();
  };

  return (
    <section
      ref={ref}
      id="built"
      data-clock="10:00"
      tabIndex={-1}
      aria-labelledby="built-title"
      className="relative overflow-hidden py-[clamp(6rem,14vh,10rem)] lg:flex lg:h-[100svh] lg:min-h-[640px] lg:flex-col lg:pb-6 lg:pt-20"
    >
      <div className="mx-auto w-full max-w-7xl px-[clamp(1.25rem,5vw,4rem)]">
        <Clock time="10:00" compact>Morning output already past 18 MW</Clock>
        <div className="grid gap-6 lg:grid-cols-[1fr_1fr] lg:items-end">
          <Reveal id="built-title" className="display-tight text-[clamp(2.25rem,5vw,4.25rem)] lg:text-[clamp(2.25rem,3.6vw,3.25rem)]">
            How it was built, step by step
          </Reveal>
          <p className="measure text-base-content/80">
            Eight stages turn raw plant logs into a model small enough for a microcontroller. Every figure here comes
            from the pipeline in the repository; tap one to see it full size.
          </p>
        </div>
      </div>

      <div className="strip-frame mt-12 lg:mt-6 lg:flex lg:min-h-0 lg:flex-1 lg:flex-col lg:justify-center">
        <div className="px-[clamp(1.25rem,5vw,4rem)] lg:px-0">
        <TracingBeam beamClassName="lg:hidden">
          <ol className="strip flex flex-col gap-14 lg:w-max lg:flex-row lg:gap-8 lg:pl-[max(4rem,calc((100vw-80rem)/2+4rem))] lg:pr-16">
            {STEPS.map((s, i) => (
              <li key={s.title} className="lg:w-[30rem] lg:shrink-0">
                <TiltCard max={5} className="panel h-full p-5 sm:p-6">
                  <div className="flex items-baseline justify-between gap-4" data-depth="24">
                    <span className="clockstamp text-4xl text-sun">{String(i + 1).padStart(2, "0")}</span>
                    <span className="text-right text-sm font-medium text-base-content/90">{s.stat}</span>
                  </div>
                  <h3 className="display-tight mt-3 text-2xl" data-depth="18">
                    {s.title}
                  </h3>
                  <p className="mt-2 text-[0.9375rem] text-base-content/80 lg:line-clamp-4">{s.text}</p>
                  <div className="mt-5" data-depth="36">
                    <Figure step={s} onOpen={openFigure} />
                  </div>
                </TiltCard>
              </li>
            ))}
          </ol>
        </TracingBeam>
        </div>
        <div className="mx-auto mt-6 hidden h-0.5 w-[calc(100%-8rem)] max-w-7xl bg-base-content/10 lg:block">
          <div className="strip-progress h-full origin-left scale-x-0 bg-sun" />
        </div>
      </div>

      <div className="mx-auto mt-10 w-full max-w-7xl px-[clamp(1.25rem,5vw,4rem)] lg:mt-4">
        <a href={NOTEBOOK_URL} target="_blank" rel="noreferrer" className="link link-hover text-sm text-base-content/85">
          Open the executed notebook on GitHub
        </a>
      </div>

      <dialog ref={dialogRef} className="modal" onClose={() => setOpen(null)} aria-label={open?.alt ?? "Figure"}>
        <div className="modal-box max-w-6xl bg-base-200 p-3 sm:p-5">
          {open && (
            <>
              <img
                src={`/figures/${open.figure}-1400.webp`}
                width={sizes[open.figure][0]}
                height={sizes[open.figure][1]}
                alt={open.alt}
                className="h-auto w-full rounded-[0.625rem] bg-white"
              />
              <p className="mt-3 px-1 text-sm text-base-content/80">
                <span className="font-medium text-base-content">{open.title}.</span> {open.alt}.
              </p>
            </>
          )}
          <div className="modal-action mt-3">
            <form method="dialog">
              <button className="btn btn-sm">Close</button>
            </form>
          </div>
        </div>
        <form method="dialog" className="modal-backdrop">
          <button aria-label="Close figure">close</button>
        </form>
      </dialog>
    </section>
  );
}
