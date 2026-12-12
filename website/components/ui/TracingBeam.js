"use client";
import { useRef } from "react";
import { gsap, useGSAP } from "@/lib/gsap";
import { cn } from "@/lib/cn";

/**
 * Tracing beam, after the Aceternity UI component: a line down the left edge that fills as the
 * reader moves through the content, with a bright head at the current position.
 */
export default function TracingBeam({ children, className, beamClassName }) {
  const ref = useRef(null);

  useGSAP(
    () => {
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const st = {
        trigger: ref.current,
        start: "top 70%",
        end: "bottom 60%",
        scrub: reduced ? false : 0.4,
      };
      if (reduced) {
        gsap.set(".beam-fill", { scaleY: 1 });
        gsap.set(".beam-head", { top: "100%" });
        return;
      }
      gsap.to(".beam-fill", { scaleY: 1, ease: "none", scrollTrigger: st });
      gsap.to(".beam-head", { top: "100%", ease: "none", scrollTrigger: st });
    },
    { scope: ref }
  );

  return (
    <div ref={ref} className={cn("relative pl-10 sm:pl-14", beamClassName && "lg:pl-0", className)}>
      <div className={cn("beam-track text-base-content", beamClassName)} aria-hidden="true">
        <div className="beam-fill" />
        <div
          className="beam-head absolute left-1/2 top-0 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-sun"
          style={{ boxShadow: "0 0 0 4px rgb(244 162 60 / 0.18), 0 0 18px 4px rgb(244 162 60 / 0.55)" }}
        />
      </div>
      {children}
    </div>
  );
}
