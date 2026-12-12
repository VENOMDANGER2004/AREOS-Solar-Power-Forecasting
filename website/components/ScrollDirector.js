"use client";
import { gsap, ScrollTrigger, ScrollSmoother, useGSAP } from "@/lib/gsap";
import { dayClock, toMinutes } from "@/lib/dayClock";

/**
 * Wires the page scroll to the day clock and, on desktop, adds GSAP ScrollSmoother.
 * Each section carries data-clock="HH:MM"; the clock moves linearly between sections,
 * so the HUD and the sky always agree with what is on screen.
 */
export default function ScrollDirector() {
  useGSAP(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;

    let smoother = null;
    if (fine && !reduced) {
      smoother = ScrollSmoother.create({
        wrapper: "#smooth-wrapper",
        content: "#smooth-content",
        smooth: 1.05,
        effects: false,
        smoothTouch: false,
        normalizeScroll: false,
      });
    }

    const marks = gsap.utils.toArray("[data-clock]").map((el) => ({
      minutes: toMinutes(el.dataset.clock),
      trigger: ScrollTrigger.create({ trigger: el, start: "top 55%", refreshPriority: -1 }),
    }));

    const clockAt = (y) => {
      if (!marks.length) return 315;
      const pts = marks.map((m, i) => ({ y: i === 0 ? 0 : m.trigger.start, minutes: m.minutes }));
      if (y <= pts[0].y) return pts[0].minutes;
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        if (y < b.y) return a.minutes + ((y - a.y) / Math.max(1, b.y - a.y)) * (b.minutes - a.minutes);
      }
      const last = pts[pts.length - 1];
      const end = ScrollTrigger.maxScroll(window) || last.y + 1;
      return last.minutes + ((y - last.y) / Math.max(1, end - last.y)) * 20;
    };

    ScrollTrigger.create({
      start: 0,
      end: "max",
      refreshPriority: -2,
      onUpdate: (self) => dayClock.set(clockAt(self.scroll())),
      onRefresh: (self) => dayClock.set(clockAt(self.scroll())),
    });

    // Darken the sky behind text once the opening shot has passed.
    const root = document.documentElement;
    gsap.fromTo(
      root,
      { "--scrim": 0 },
      {
        "--scrim": 1,
        ease: "none",
        scrollTrigger: { trigger: "#top", start: "bottom 95%", end: "bottom 35%", scrub: true },
      }
    );

    // Anchor links go through the smoother when it is active.
    const onClick = (e) => {
      const a = e.target.closest?.('a[href^="#"]');
      if (!a) return;
      const id = a.getAttribute("href").slice(1);
      const target = id && document.getElementById(id);
      if (!target) return;
      e.preventDefault();
      if (smoother) smoother.scrollTo(target, true, "top top");
      else target.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
      history.replaceState(null, "", `#${id}`);
      target.focus?.({ preventScroll: true });
    };
    document.addEventListener("click", onClick);

    // Fonts and lazy images change the layout; recompute trigger positions once they settle.
    document.fonts?.ready.then(() => ScrollTrigger.refresh());
    const onLoad = () => ScrollTrigger.refresh();
    window.addEventListener("load", onLoad);

    return () => {
      document.removeEventListener("click", onClick);
      window.removeEventListener("load", onLoad);
      smoother?.kill();
    };
  }, []);

  return null;
}
