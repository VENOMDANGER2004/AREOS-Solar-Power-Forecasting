"use client";
import { useEffect, useState } from "react";
import { dayClock } from "@/lib/dayClock";
import { slotAt, DECISIONS } from "@/lib/data";
import { cn } from "@/lib/cn";

// Which energy paths are live for each decision.
const FLOWS = {
  2: { solarHouse: true, solarBattery: true, grid: false },
  1: { solarHouse: true, solarBattery: false, grid: true },
  0: { solarHouse: false, solarBattery: false, grid: true },
};

const MODES = [
  { id: "auto", label: "Follow the day" },
  { id: 2, label: "Solar priority" },
  { id: 1, label: "Hybrid" },
  { id: 0, label: "Grid only" },
];

/** A house with rooftop panels, a battery and the grid. Lit paths show where power flows. */
export default function HouseFlow() {
  const [mode, setMode] = useState("auto");
  const [auto, setAuto] = useState(1);

  useEffect(() => dayClock.subscribe((m) => setAuto(slotAt(m).decision)), []);

  const code = mode === "auto" ? auto : mode;
  const f = FLOWS[code];
  const d = DECISIONS[code];
  const path = (on, color) => ({
    className: cn("fill-none transition-opacity duration-500", on && "wire-flow"),
    stroke: color,
    strokeWidth: 3,
    strokeLinecap: "round",
    opacity: on ? 1 : 0.12,
  });

  return (
    <div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Decision to show">
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            aria-pressed={mode === m.id}
            onClick={() => setMode(m.id)}
            className={cn("btn btn-sm", mode === m.id ? "btn-primary" : "btn-ghost border-base-content/15")}
          >
            {m.label}
          </button>
        ))}
      </div>

      <svg viewBox="0 0 720 420" className="mt-6 w-full" role="img" aria-label={`House energy flow for the ${d.label.toLowerCase()} decision`}>
        {/* sun */}
        <g opacity={code === 0 ? 0.35 : 1} className="transition-opacity duration-500">
          <circle cx="92" cy="70" r="30" fill="#f4a23c" />
          {Array.from({ length: 8 }).map((_, k) => {
            const a = (k / 8) * Math.PI * 2;
            return (
              <line
                key={k}
                x1={92 + Math.cos(a) * 40}
                y1={70 + Math.sin(a) * 40}
                x2={92 + Math.cos(a) * 52}
                y2={70 + Math.sin(a) * 52}
                stroke="#f4a23c"
                strokeWidth="3"
                strokeLinecap="round"
              />
            );
          })}
        </g>
        <path d="M120 96 C 200 120, 260 140, 330 168" {...path(code !== 0, "#f4a23c")} />

        {/* grid pylon */}
        <g className="stroke-base-content/55" strokeWidth="2" fill="none">
          <path d="M60 380 L84 200 L108 380 M66 330 H102 M72 280 H96 M78 236 H90 M50 220 H118 M56 250 H112" />
        </g>
        <text x="84" y="404" textAnchor="middle" className="fill-base-content/70" style={{ fontSize: 14 }}>
          Grid
        </text>
        <path d="M118 222 C 180 240, 220 280, 262 300" {...path(f.grid, "#e5534b")} />

        {/* house */}
        <path d="M250 200 L400 110 L550 200" className="fill-base-300 stroke-base-content/40" strokeWidth="2" />
        <g transform="translate(300 150) skewX(-28)">
          {[0, 1, 2, 3].map((c) =>
            [0, 1].map((r) => (
              <rect key={`${c}${r}`} x={c * 30} y={r * 20} width="27" height="17" rx="1.5" className="fill-cell-deep stroke-cell/70" strokeWidth="1" />
            ))
          )}
        </g>
        <rect x="262" y="200" width="276" height="180" rx="4" className="fill-base-200 stroke-base-content/30" strokeWidth="2" />
        {[
          [296, 236],
          [436, 236],
        ].map(([x, y]) => (
          <rect
            key={x}
            x={x}
            y={y}
            width="68"
            height="52"
            rx="3"
            fill={d.color}
            opacity="0.85"
            className="transition-[fill] duration-500"
          />
        ))}
        <rect x="372" y="300" width="56" height="80" rx="3" className="fill-base-300" />
        <text x="400" y="404" textAnchor="middle" className="fill-base-content/70" style={{ fontSize: 14 }}>
          Home, 1.2 kW load
        </text>
        <path d="M360 196 C 360 230, 380 250, 400 262" {...path(f.solarHouse, "#4cc38a")} />

        {/* battery */}
        <g>
          <rect x="604" y="286" width="56" height="94" rx="6" className="fill-base-300 stroke-base-content/40" strokeWidth="2" />
          <rect x="620" y="278" width="24" height="8" rx="2" className="fill-base-content/40" />
          <rect
            x="612"
            y={code === 2 ? 296 : 330}
            width="40"
            height={code === 2 ? 76 : 42}
            rx="3"
            fill="#4cc38a"
            className="transition-all duration-700"
          />
        </g>
        <text x="632" y="404" textAnchor="middle" className="fill-base-content/70" style={{ fontSize: 14 }}>
          Battery
        </text>
        <path d="M470 160 C 560 170, 620 220, 632 276" {...path(f.solarBattery, "#4cc38a")} />
      </svg>

      <p className="mt-2 flex items-center gap-2 text-sm text-base-content/85" aria-live="polite">
        <span className="size-2.5 rounded-full" style={{ background: d.color }} aria-hidden="true" />
        {d.label}
        {mode === "auto" && <span className="text-mist">, the decision for the time you have scrolled to</span>}
      </p>
    </div>
  );
}
