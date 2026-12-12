"use client";
import { useEffect, useRef, useState } from "react";
import { SPLINE_SCENE } from "@/lib/site";

/**
 * Optional Spline scene. Set NEXT_PUBLIC_SPLINE_SCENE to a scene URL exported from Spline
 * (Export > Code). The runtime is only downloaded when a scene is set and the stage is near
 * the screen; the render loop stops while it is off screen.
 */
export default function SplineStage({ className }) {
  const wrapRef = useRef(null);
  const canvasRef = useRef(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!SPLINE_SCENE) return;
    let app = null;
    let disposed = false;
    const io = new IntersectionObserver(
      async ([e]) => {
        if (!e.isIntersecting || app) return;
        io.disconnect();
        try {
          const { Application } = await import("@splinetool/runtime");
          if (disposed) return;
          app = new Application(canvasRef.current);
          await app.load(SPLINE_SCENE);
          if (!disposed) setReady(true);
        } catch (err) {
          console.warn("AREOS: Spline scene could not load", err);
        }
      },
      { rootMargin: "300px 0px" }
    );
    io.observe(wrapRef.current);
    const vis = new IntersectionObserver(([e]) => {
      if (!app) return;
      e.isIntersecting ? app.play?.() : app.stop?.();
    });
    vis.observe(wrapRef.current);
    return () => {
      disposed = true;
      io.disconnect();
      vis.disconnect();
      app?.dispose?.();
    };
  }, []);

  if (!SPLINE_SCENE) return null;

  return (
    <div ref={wrapRef} className={className}>
      <canvas
        ref={canvasRef}
        className={`size-full transition-opacity duration-700 ${ready ? "opacity-100" : "opacity-0"}`}
        aria-label="Interactive 3D scene made in Spline"
      />
    </div>
  );
}
