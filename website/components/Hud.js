"use client";
import { useEffect, useRef } from "react";
import { dayClock, formatClock } from "@/lib/dayClock";
import { slotAt, DECISIONS, HERO_DAY } from "@/lib/data";

const fmtMW = (v) => (v >= 10 ? v.toFixed(1) : v.toFixed(2));

/**
 * The corner readout. It shows the held-out reading for the slot that matches the page's
 * time of day: what the plant really produced, what AREOS predicted, and the decision.
 * Values are written straight into the DOM; scrolling never re-renders React.
 */
export default function Hud() {
  const ref = useRef(null);

  useEffect(() => {
    const root = ref.current;
    const q = (k) => root.querySelector(`[data-k="${k}"]`);
    const el = {
      clock: q("clock"),
      irr: q("irr"),
      actual: q("actual"),
      pred: q("pred"),
      predM: q("predM"),
      actualM: q("actualM"),
      decision: q("decision"),
      dot: q("dot"),
      bar: q("bar"),
      barPred: q("barPred"),
    };
    let last = "";
    return dayClock.subscribe((m) => {
      const s = slotAt(m);
      const key = `${Math.floor(m)}|${s.time}`;
      if (key === last) return;
      last = key;
      el.clock.textContent = formatClock(m);
      el.irr.textContent = s.night ? "0.00" : s.irr.toFixed(2);
      el.actual.textContent = s.night ? "0.00" : fmtMW(s.actual);
      el.pred.textContent = s.night ? "0.00" : fmtMW(s.pred);
      el.predM.textContent = el.pred.textContent;
      el.actualM.textContent = el.actual.textContent;
      const d = DECISIONS[s.decision];
      el.decision.textContent = s.night ? "Night: grid only" : d.label;
      el.dot.style.background = d.color;
      el.dot.style.boxShadow = `0 0 10px ${d.color}`;
      el.bar.style.transform = `scaleX(${Math.min(1, s.actual / 30)})`;
      el.barPred.style.left = `${Math.min(100, (s.pred / 30) * 100)}%`;
    });
  }, []);

  return (
    <aside
      ref={ref}
      aria-hidden="true"
      className="hud pointer-events-none fixed inset-x-3 bottom-3 z-40 panel px-3.5 py-2.5 text-[0.8125rem] leading-tight opacity-0 sm:inset-x-auto sm:bottom-5 sm:right-5 sm:w-[18.5rem] sm:px-4 sm:py-3"
    >
      <div className="flex items-center justify-between gap-3 sm:items-baseline">
        <span className="clockstamp text-[1.5rem] text-base-content sm:text-[1.75rem]" data-k="clock">
          05:15
        </span>
        <span className="hidden text-xs text-mist sm:inline">{HERO_DAY.label} 2020, Plant 1</span>
        <span className="flex items-baseline gap-1.5 sm:hidden">
          <span className="text-[0.6875rem] text-mist">Predicted</span>
          <span className="num text-base text-sun" data-k="predM">0.00</span>
          <span className="text-[0.6875rem] text-mist">MW</span>
        </span>
      </div>
      <div className="mt-2 hidden grid-cols-3 gap-2 num sm:grid">
        <div>
          <div className="text-mist text-[0.6875rem]">Sun, kW/m²</div>
          <div className="text-base text-base-content" data-k="irr">0.00</div>
        </div>
        <div>
          <div className="text-mist text-[0.6875rem]">Actual, MW</div>
          <div className="text-base text-base-content" data-k="actual">0.00</div>
        </div>
        <div>
          <div className="text-mist text-[0.6875rem]">Predicted, MW</div>
          <div className="text-base text-sun" data-k="pred">0.00</div>
        </div>
      </div>
      <div className="relative mt-2 hidden h-1 rounded-full bg-base-content/10 sm:block">
        <div
          data-k="bar"
          className="absolute inset-0 origin-left rounded-full bg-base-content/60 transition-transform duration-300"
          style={{ transform: "scaleX(0)" }}
        />
        <div
          data-k="barPred"
          className="absolute -top-1 h-3 w-0.5 rounded-full bg-sun transition-[left] duration-300"
          style={{ left: "0%" }}
        />
      </div>
      <div className="mt-1.5 flex items-center gap-2 sm:mt-2.5">
        <span data-k="dot" className="inline-block size-2 rounded-full" style={{ background: "#e5534b" }} />
        <span data-k="decision" className="font-medium">
          Night: grid only
        </span>
        <span className="ml-auto text-xs text-mist sm:hidden">Actual <span className="num text-base-content" data-k="actualM">0.00</span></span>
      </div>
    </aside>
  );
}
