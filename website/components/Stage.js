"use client";
import { useEffect, useRef } from "react";
import { dayClock } from "@/lib/dayClock";
import { slotAt } from "@/lib/data";

/**
 * Fixed full-screen 3D sky. The Three.js bundle loads after first paint (idle time), so the
 * page text is the first thing on screen; the CSS gradient behind it is the fallback when
 * WebGL is unavailable.
 */
export default function Stage() {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    let scene = null;
    let unsub = null;
    let io = null;
    let cancelled = false;

    const lite =
      window.matchMedia("(pointer: coarse)").matches ||
      window.innerWidth < 768 ||
      (navigator.deviceMemory && navigator.deviceMemory <= 4) ||
      (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4);
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const boot = async () => {
      try {
        const { createDayScene } = await import("./three/dayScene");
        if (cancelled) return;
        scene = createDayScene(canvas, { lite, reducedMotion });
        scene.onFirstFrame(() => {
          canvas.dataset.ready = "true";
        });
        unsub = dayClock.subscribe((m) => scene.setTime(m, slotAt(m)));

        // Keep the render loop running only while the opening shot is on screen.
        const hero = document.getElementById("top");
        if (hero) {
          io = new IntersectionObserver(([entry]) => scene.setContinuous(entry.isIntersecting), {
            threshold: 0.15,
          });
          io.observe(hero);
        }
      } catch (err) {
        // No WebGL: the gradient behind the canvas stays.
        console.warn("AREOS: 3D scene unavailable", err);
      }
    };

    const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 200));
    const cancelIdle = window.cancelIdleCallback || clearTimeout;
    const handle = idle(boot, { timeout: 1500 });

    return () => {
      cancelled = true;
      cancelIdle(handle);
      io?.disconnect();
      unsub?.();
      scene?.dispose();
    };
  }, []);

  return (
    <div className="stage" aria-hidden="true">
      <canvas ref={canvasRef} />
    </div>
  );
}
