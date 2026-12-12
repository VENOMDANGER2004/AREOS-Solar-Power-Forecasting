"use client";
import { useEffect, useRef, useState } from "react";
import { PARTS } from "@/lib/hardware";
import { dayClock } from "@/lib/dayClock";
import { slotAt } from "@/lib/data";
import { cn } from "@/lib/cn";

const SHORT = {
  esp32: "ESP32",
  panel: "Panel",
  ldr: "LDR",
  dht11: "DHT11",
  divider: "Divider",
  acs712: "ACS712",
  relay: "Relay",
  leds: "LEDs",
};

/**
 * Babylon.js model of the node. The engine (a large bundle) is only downloaded when the viewer
 * comes within 400 px of the screen, and its render loop runs only while it is visible.
 * Labels are real buttons, so parts can be picked with a keyboard too.
 */
export default function CircuitViewer({ selected, onSelect }) {
  const wrapRef = useRef(null);
  const canvasRef = useRef(null);
  const labelRefs = useRef({});
  const sceneRef = useRef(null);
  const onSelectRef = useRef(onSelect);
  const [status, setStatus] = useState("idle");

  const selectedRef = useRef(selected);
  onSelectRef.current = onSelect;
  selectedRef.current = selected;

  useEffect(() => {
    const wrap = wrapRef.current;
    let disposed = false;
    let unsub = null;
    let runIO = null;

    const updateLabels = (list) => {
      for (const l of list) {
        const el = labelRefs.current[l.id];
        if (!el) continue;
        el.style.transform = `translate3d(${l.x}px, ${l.y}px, 0) translate(-50%, -100%)`;
        el.style.opacity = l.visible ? "1" : "0";
      }
    };

    const load = async () => {
      setStatus("loading");
      try {
        const { createCircuitScene } = await import("../babylon/circuitScene");
        if (disposed) return;
        const scene = createCircuitScene(canvasRef.current, {
          lite: window.matchMedia("(pointer: coarse)").matches || window.innerWidth < 768,
          reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
          onPick: (id) => onSelectRef.current?.(id),
          onLabels: updateLabels,
        });
        sceneRef.current = scene;
        scene.select(selectedRef.current);
        unsub = dayClock.subscribe((m) => scene.setDecision(slotAt(m).decision));
        await scene.ready();
        if (disposed) return;
        setStatus("ready");
        runIO = new IntersectionObserver(([e]) => scene.setRunning(e.isIntersecting && !document.hidden), {
          threshold: 0.05,
        });
        runIO.observe(wrap);
      } catch (err) {
        console.warn("AREOS: circuit viewer unavailable", err);
        if (!disposed) setStatus("error");
      }
    };

    const nearIO = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          nearIO.disconnect();
          load();
        }
      },
      { rootMargin: "400px 0px" }
    );
    nearIO.observe(wrap);

    const onVis = () => sceneRef.current?.setRunning(!document.hidden && wrap.getBoundingClientRect().top < innerHeight);
    document.addEventListener("visibilitychange", onVis);

    return () => {
      disposed = true;
      nearIO.disconnect();
      runIO?.disconnect();
      unsub?.();
      document.removeEventListener("visibilitychange", onVis);
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
  }, []);

  useEffect(() => {
    sceneRef.current?.select(selected);
  }, [selected]);

  return (
    <div
      ref={wrapRef}
      className="relative aspect-[4/3] w-full overflow-hidden rounded-box border hairline bg-[radial-gradient(80%_70%_at_50%_45%,#1a2450,#0b1126)] sm:aspect-[16/10]"
    >
      <canvas
        ref={canvasRef}
        className={cn("absolute inset-0 size-full outline-none transition-opacity duration-700", status === "ready" ? "opacity-100" : "opacity-0")}
        aria-label="3D model of the AREOS sensor node. Drag sideways to turn it."
        role="img"
      />
      <div className={cn("pointer-events-none absolute inset-0 transition-opacity duration-500", status === "ready" ? "opacity-100" : "invisible opacity-0")}>
        {PARTS.map((p) => (
          <button
            key={p.id}
            ref={(el) => {
              labelRefs.current[p.id] = el;
            }}
            type="button"
            onClick={() => onSelect(selected === p.id ? null : p.id)}
            aria-pressed={selected === p.id}
            className={cn(
              "pointer-events-auto absolute left-0 top-0 rounded-full border px-2.5 py-1 text-xs font-medium opacity-0 backdrop-blur transition-[opacity,background-color,color] duration-300",
              selected === p.id
                ? "border-sun bg-sun text-primary-content"
                : "border-base-content/20 bg-base-100/70 text-base-content hover:border-sun/70"
            )}
          >
            {SHORT[p.id]}
          </button>
        ))}
      </div>
      {status !== "ready" && (
        <div className="absolute inset-0 grid place-items-center text-sm text-mist">
          {status === "error" ? "3D view needs WebGL. The schematic and pin map show the same wiring." : "Loading the 3D model"}
          {status === "loading" && <span className="loading loading-dots loading-sm ml-2 align-middle" />}
        </div>
      )}
      <p className="pointer-events-none absolute bottom-3 right-4 text-xs text-mist">Drag sideways to turn</p>
    </div>
  );
}
