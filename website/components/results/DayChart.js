"use client";
import { useMemo, useRef, useState } from "react";
import { gsap, useGSAP } from "@/lib/gsap";
import { DAYS, DECISIONS, HERO_DAY } from "@/lib/data";
import { formatClock } from "@/lib/dayClock";
import { cn } from "@/lib/cn";
import { useMedia } from "@/lib/useMedia";

// Colours validated for this surface with the dataviz palette check (CVD-safe pair).
const ACTUAL = "#c2621a";
const PRED = "#2c55c8";

const X0 = 330; // 05:30
const X1 = 1170; // 19:30
const YMAX = 30;
// Two geometries: a wide one, and a narrow one for phones so the axis text stays readable.
const GEOM = {
  wide: { W: 820, H: 340, M: { l: 58, r: 18, t: 18, b: 34 }, ticks: [360, 480, 600, 720, 840, 960, 1080], font: 12 },
  narrow: { W: 400, H: 280, M: { l: 34, r: 10, t: 14, b: 28 }, ticks: [360, 540, 720, 900, 1080], font: 12 },
};
function scales(g) {
  const x = (m) => g.M.l + ((m - X0) / (X1 - X0)) * (g.W - g.M.l - g.M.r);
  const y = (v) => g.M.t + (1 - v / YMAX) * (g.H - g.M.t - g.M.b);
  return { x, y };
}
const line = (rows, key, { x, y }) => rows.map((r, i) => `${i ? "L" : "M"}${x(r.minutes).toFixed(1)} ${y(r[key]).toFixed(1)}`).join(" ");
const band = (rows, { x, y }) =>
  `${rows.map((r, i) => `${i ? "L" : "M"}${x(r.minutes).toFixed(1)} ${y(r.p90).toFixed(1)}`).join(" ")} ` +
  `${[...rows].reverse().map((r) => `L${x(r.minutes).toFixed(1)} ${y(r.p10).toFixed(1)}`).join(" ")} Z`;

function dayStats(rows) {
  let err = 0;
  let tot = 0;
  let inBand = 0;
  for (const r of rows) {
    err += Math.abs(r.pred - r.actual);
    tot += r.actual;
    if (r.actual >= r.p10 && r.actual <= r.p90) inBand += 1;
  }
  return { accuracy: 100 * (1 - err / tot), inBand: (100 * inBand) / rows.length, energy: tot * 0.25 };
}

export default function DayChart() {
  const ref = useRef(null);
  const [date, setDate] = useState(HERO_DAY.date);
  const [hover, setHover] = useState(null);
  const day = DAYS.find((d) => d.date === date);
  const rows = day.rows;
  const stats = useMemo(() => dayStats(rows), [rows]);
  const narrow = useMedia("(max-width: 640px)");
  const g = narrow ? GEOM.narrow : GEOM.wide;
  const { W, H, M } = g;
  const sc = useMemo(() => scales(g), [g]);
  const { x, y } = sc;
  const paths = useMemo(() => ({ band: band(rows, sc), pred: line(rows, "pred", sc), actual: line(rows, "actual", sc) }), [rows, sc]);

  useGSAP(
    () => {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const st = { trigger: ref.current, start: "top 80%", once: true };
      gsap.from(".dc-line", { drawSVG: "0%", duration: 1.6, ease: "power2.inOut", stagger: 0.15, scrollTrigger: st });
      gsap.from(".dc-band", { opacity: 0, duration: 1.2, delay: 0.4, scrollTrigger: { ...st } });
    },
    { scope: ref, dependencies: [date, narrow], revertOnUpdate: true }
  );

  const pick = (clientX) => {
    const svg = ref.current.querySelector("svg.dc-plot");
    const r = svg.getBoundingClientRect();
    const vx = ((clientX - r.left) / r.width) * W;
    const m = X0 + ((vx - M.l) / (W - M.l - M.r)) * (X1 - X0);
    let best = 0;
    for (let i = 1; i < rows.length; i++) if (Math.abs(rows[i].minutes - m) < Math.abs(rows[best].minutes - m)) best = i;
    setHover(best);
  };

  const onKey = (e) => {
    if (e.key === "ArrowRight") setHover((h) => Math.min(rows.length - 1, (h ?? -1) + 1));
    else if (e.key === "ArrowLeft") setHover((h) => Math.max(0, (h ?? rows.length) - 1));
    else if (e.key === "Escape") setHover(null);
    else return;
    e.preventDefault();
  };

  const h = hover != null ? rows[hover] : null;
  const tipLeft = h ? (x(h.minutes) / W) * 100 : 0;

  return (
    <div ref={ref}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="no-scrollbar -mx-1 max-w-[calc(100%+0.5rem)] overflow-x-auto px-1">
        <div className="join" role="group" aria-label="Held-out day">
          {DAYS.map((d) => (
            <button
              key={d.date}
              type="button"
              aria-pressed={d.date === date}
              onClick={() => {
                setDate(d.date);
                setHover(null);
              }}
              className={cn("btn join-item btn-sm", d.date === date ? "btn-neutral" : "btn-ghost border-base-content/15")}
            >
              {d.label.slice(0, 6)}
            </button>
          ))}
        </div>
        </div>
        <dl className="flex gap-6 text-sm">
          <div>
            <dt className="text-base-content/60">Accuracy this day</dt>
            <dd className="num text-lg font-semibold">{stats.accuracy.toFixed(1)} %</dd>
          </div>
          <div>
            <dt className="text-base-content/60">Inside the band</dt>
            <dd className="num text-lg font-semibold">{stats.inBand.toFixed(0)} %</dd>
          </div>
          <div>
            <dt className="text-base-content/60">Energy</dt>
            <dd className="num text-lg font-semibold">{stats.energy.toFixed(0)} MWh</dd>
          </div>
        </dl>
      </div>

      <ul className="mt-5 flex flex-wrap gap-x-5 gap-y-1 text-sm text-base-content/80" aria-label="Legend">
        <li className="flex items-center gap-2">
          <span className="h-0.5 w-5 rounded" style={{ background: ACTUAL }} /> Actual output
        </li>
        <li className="flex items-center gap-2">
          <span className="h-0.5 w-5 rounded" style={{ background: PRED }} /> AREOS prediction
        </li>
        <li className="flex items-center gap-2">
          <span className="h-3 w-5 rounded-sm" style={{ background: PRED, opacity: 0.14 }} /> 80 % band
        </li>
      </ul>

      <div className="relative mt-2">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="dc-plot w-full touch-pan-y select-none outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-md"
          role="img"
          aria-label={`Actual and predicted plant output on ${day.label} 2020. Use the left and right arrow keys to read each 15-minute slot.`}
          tabIndex={0}
          onKeyDown={onKey}
          onPointerMove={(e) => pick(e.clientX)}
          onPointerDown={(e) => pick(e.clientX)}
          onPointerLeave={(e) => e.pointerType === "mouse" && setHover(null)}
        >
          {[0, 10, 20, 30].map((v) => (
            <g key={v}>
              <line x1={M.l} x2={W - M.r} y1={y(v)} y2={y(v)} className="stroke-base-content/10" strokeWidth="1" />
              <text x={M.l - 8} y={y(v) + 4} textAnchor="end" className="num fill-base-content/60" style={{ fontSize: g.font }}>
                {v === 30 && !narrow ? "30 MW" : v}
              </text>
            </g>
          ))}
          {g.ticks.map((m) => (
            <text key={m} x={x(m)} y={H - 8} textAnchor="middle" className="num fill-base-content/60" style={{ fontSize: g.font }}>
              {formatClock(m)}
            </text>
          ))}
          {narrow && (
            <text x={4} y={10} className="fill-base-content/60" style={{ fontSize: g.font }}>
              MW
            </text>
          )}
          <path className="dc-band" d={paths.band} fill={PRED} fillOpacity="0.14" />
          <path className="dc-line" d={paths.pred} fill="none" stroke={PRED} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
          <path className="dc-line" d={paths.actual} fill="none" stroke={ACTUAL} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
          {h && (
            <g pointerEvents="none">
              <line x1={x(h.minutes)} x2={x(h.minutes)} y1={M.t} y2={H - M.b} className="stroke-base-content/40" strokeWidth="1" />
              <circle cx={x(h.minutes)} cy={y(h.actual)} r="4.5" fill={ACTUAL} className="stroke-base-100" strokeWidth="2" />
              <circle cx={x(h.minutes)} cy={y(h.pred)} r="4.5" fill={PRED} className="stroke-base-100" strokeWidth="2" />
            </g>
          )}
        </svg>

        {h && (
          <div
            className="pointer-events-none absolute top-2 z-10 w-48 rounded-box border border-base-content/10 bg-base-100 p-3 text-sm shadow-lg"
            style={{
              left: `${tipLeft}%`,
              transform: tipLeft < 55 ? "translateX(14px)" : "translateX(calc(-100% - 14px))",
            }}
            role="status"
          >
            <p className="num font-semibold">{h.time}</p>
            <p className="mt-1 flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5">
                <span className="size-2 rounded-full" style={{ background: ACTUAL }} />
                Actual
              </span>
              <span className="num">{h.actual.toFixed(2)} MW</span>
            </p>
            <p className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5">
                <span className="size-2 rounded-full" style={{ background: PRED }} />
                Predicted
              </span>
              <span className="num">{h.pred.toFixed(2)} MW</span>
            </p>
            <p className="flex justify-between gap-2 text-base-content/70">
              <span>80 % band</span>
              <span className="num">
                {h.p10.toFixed(1)} to {h.p90.toFixed(1)}
              </span>
            </p>
            <p className="mt-1 border-t border-base-content/10 pt-1">{DECISIONS[h.decision].label}</p>
          </div>
        )}
      </div>

      {/* Decision for each slot, as a thin segmented strip on the same time axis */}
      <svg viewBox={`0 0 ${W} 22`} className="w-full" aria-hidden="true">
        {rows.map((r) => (
          <rect
            key={r.time}
            x={x(r.minutes) + 1}
            y="4"
            width={Math.max(1, x(r.minutes + 15) - x(r.minutes) - 2)}
            height="8"
            rx="2"
            fill={DECISIONS[r.decision].color}
            opacity={hover == null || rows[hover] === r ? 1 : 0.55}
          />
        ))}
      </svg>
      <ul className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-sm text-base-content/80" aria-label="Decision colours">
        {[2, 1, 0].map((c) => (
          <li key={c} className="flex items-center gap-2">
            <span className="size-2.5 rounded-sm" style={{ background: DECISIONS[c].color }} />
            {DECISIONS[c].label}
          </li>
        ))}
      </ul>

      <details className="collapse collapse-arrow mt-5 border border-base-content/10 bg-base-200/60">
        <summary className="collapse-title text-sm font-medium">Show the numbers for {day.label}</summary>
        <div className="collapse-content overflow-x-auto">
          <table className="table table-xs">
            <thead>
              <tr>
                <th>Time</th>
                <th className="text-right">Sun, kW/m²</th>
                <th className="text-right">Actual, MW</th>
                <th className="text-right">Predicted, MW</th>
                <th className="text-right">80 % band, MW</th>
                <th>Decision</th>
              </tr>
            </thead>
            <tbody className="num">
              {rows.map((r) => (
                <tr key={r.time}>
                  <td>{r.time}</td>
                  <td className="text-right">{r.irr.toFixed(2)}</td>
                  <td className="text-right">{r.actual.toFixed(2)}</td>
                  <td className="text-right">{r.pred.toFixed(2)}</td>
                  <td className="text-right">
                    {r.p10.toFixed(1)} to {r.p90.toFixed(1)}
                  </td>
                  <td>{DECISIONS[r.decision].label}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
