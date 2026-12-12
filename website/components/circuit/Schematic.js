"use client";
import { useRef } from "react";
import { gsap, useGSAP } from "@/lib/gsap";

// Wiring of the AREOS node as a schematic. Wires draw themselves once when the tab is shown;
// signal wires then carry a slow dashed flow toward (inputs) or away from (outputs) the ESP32.

const zigH = (x1, x2, y, n = 6, a = 6) => {
  const lead = 8;
  const w = (x2 - x1 - lead * 2) / n;
  let d = `M${x1} ${y} H${x1 + lead}`;
  for (let i = 0; i < n; i++) d += ` L${x1 + lead + w * (i + 0.5)} ${y + (i % 2 ? a : -a)}`;
  return `${d} L${x2 - lead} ${y} H${x2}`;
};
const zigV = (x, y1, y2, n = 6, a = 6) => {
  const lead = 8;
  const h = (y2 - y1 - lead * 2) / n;
  let d = `M${x} ${y1} V${y1 + lead}`;
  for (let i = 0; i < n; i++) d += ` L${x + (i % 2 ? a : -a)} ${y1 + lead + h * (i + 0.5)}`;
  return `${d} L${x} ${y2 - lead} V${y2}`;
};
const gnd = (x, y) => `M${x} ${y} V${y + 10} M${x - 10} ${y + 10} H${x + 10} M${x - 6} ${y + 14} H${x + 6} M${x - 2} ${y + 18} H${x + 2}`;

const RAIL = 56;
const GND = 506;

function Label({ x, y, children, anchor = "start", tone = "text-base-content/80", size = 13 }) {
  return (
    <text x={x} y={y} textAnchor={anchor} className={`fill-current ${tone}`} style={{ fontSize: size }}>
      {children}
    </text>
  );
}

export default function Schematic() {
  const ref = useRef(null);

  useGSAP(
    () => {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const tl = gsap.timeline({ scrollTrigger: { trigger: ref.current, start: "top 80%", once: true } });
      tl.from(".sch-draw", { drawSVG: "0%", duration: 1.4, stagger: 0.04, ease: "power2.inOut" })
        .from(".sch-part", { opacity: 0, duration: 0.6, stagger: 0.05 }, 0.3)
        .from(".sch-flow", { opacity: 0, duration: 0.6 }, ">-0.2");
    },
    { scope: ref }
  );

  const wire = "sch-draw fill-none stroke-base-content/55";
  const sig = (color) => ({ stroke: color });

  return (
    <div ref={ref} className="overflow-x-auto no-scrollbar">
      <svg
        viewBox="0 0 960 560"
        className="min-w-[760px] w-full text-base-content"
        role="img"
        aria-labelledby="sch-title sch-desc"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <title id="sch-title">AREOS node schematic</title>
        <desc id="sch-desc">
          ESP32 in the middle. Inputs on the left: LDR divider to GPIO34, DHT11 to GPIO4, panel voltage divider to
          GPIO35, ACS712 current sensor to GPIO32. Outputs on the right: relay on GPIO26 and green, yellow and red
          LEDs on GPIO25, 27 and 13. All grounds are common.
        </desc>

        {/* rails */}
        <path className={wire} d={`M110 ${RAIL} H850`} style={sig("#e5534b")} />
        <Label x={112} y={RAIL - 10} tone="text-error">3.3 V</Label>
        <path className={wire} d={`M90 ${GND} H850`} />
        <Label x={92} y={GND + 26} tone="text-base-content/60">GND</Label>

        {/* ESP32 */}
        <g className="sch-part">
          <rect x="400" y="118" width="170" height="322" rx="10" className="fill-base-300 stroke-base-content/40" />
          <Label x={485} y={142} anchor="middle" tone="text-base-content" size={15}>
            ESP32
          </Label>
          <Label x={485} y={160} anchor="middle" tone="text-base-content/60" size={11}>
            DevKit V1
          </Label>
          {[
            ["GPIO34", 186],
            ["GPIO4", 246],
            ["GPIO35", 306],
            ["GPIO32", 366],
          ].map(([t, y]) => (
            <Label key={t} x={410} y={y + 4} size={12} tone="text-base-content/70">
              {t}
            </Label>
          ))}
          {[
            ["GPIO26", 186],
            ["GPIO25", 276],
            ["GPIO27", 316],
            ["GPIO13", 356],
          ].map(([t, y]) => (
            <Label key={t} x={560} y={y + 4} anchor="end" size={12} tone="text-base-content/70">
              {t}
            </Label>
          ))}
          <Label x={440} y={112} anchor="middle" size={11} tone="text-base-content/60">
            3V3
          </Label>
          <Label x={530} y={112} anchor="middle" size={11} tone="text-base-content/60">
            VIN 5 V
          </Label>
        </g>
        <path className={wire} d={`M440 118 V${RAIL}`} style={sig("#e5534b")} />
        <path className={wire} d={`M485 440 V${GND}`} />

        {/* LDR divider -> GPIO34 */}
        <path className={wire} d={zigV(250, RAIL, 150)} />
        <Label x={262} y={108} size={12}>330 Ω</Label>
        <path className={wire} d={`M250 150 V186 H400`} style={sig("#f4a23c")} />
        <circle cx="250" cy="186" r="3.5" className="fill-current" />
        <g className="sch-part">
          <circle cx="250" cy="232" r="20" className="fill-none stroke-base-content/55" />
          <path d={zigV(250, 216, 248, 4, 5)} className="fill-none stroke-base-content/70" />
          <path d="M214 204 l12 12 m-2 -7 l2 7 l-7 -2 M206 216 l12 12 m-2 -7 l2 7 l-7 -2" className="stroke-sun fill-none" />
          <Label x={184} y={236} anchor="end">LDR</Label>
        </g>
        <path className={wire} d={`M250 186 V212 M250 252 V${GND}`} />

        {/* DHT11 -> GPIO4 */}
        <g className="sch-part">
          <rect x="296" y="226" width="70" height="40" rx="6" className="fill-base-200 stroke-base-content/40" />
          <Label x={331} y={251} anchor="middle" size={12}>DHT11</Label>
        </g>
        <path className={wire} d={`M366 246 H400`} style={sig("#6e92f0")} />
        <path className={wire} d={`M320 226 V${RAIL}`} style={sig("#e5534b")} />
        <path className={wire} d={`M342 266 V${GND}`} />

        {/* Panel, voltage divider -> GPIO35, ACS712 -> GPIO32 */}
        <g className="sch-part">
          <rect x="40" y="276" width="70" height="92" rx="4" className="fill-cell-deep/40 stroke-cell" />
          {[0, 1, 2].map((r) =>
            [0, 1].map((c) => (
              <rect key={`${r}${c}`} x={48 + c * 30} y={284 + r * 28} width="24" height="22" className="fill-cell-deep/70" />
            ))
          )}
          <Label x={75} y={392} anchor="middle" size={12}>Solar panel</Label>
          <Label x={116} y={290} size={12} tone="text-error">+</Label>
        </g>
        <path className={wire} d={`M110 300 H160 V306 H180`} style={sig("#e5534b")} />
        <path className={wire} d={zigH(180, 280, 306)} />
        <Label x={230} y={294} anchor="middle" size={12}>100 kΩ</Label>
        <path className={wire} d={`M280 306 H400`} style={sig("#b9a4e8")} />
        <circle cx="300" cy="306" r="3.5" className="fill-current" />
        <path className={wire} d={zigV(300, 306, 420)} />
        <Label x={312} y={368} size={12}>10 kΩ</Label>
        <path className={wire} d={`M300 420 V${GND}`} />

        <path className={wire} d={`M160 306 V440`} style={sig("#e5534b")} />
        <g className="sch-part">
          <rect x="140" y="440" width="96" height="44" rx="6" className="fill-error/15 stroke-error/60" />
          <Label x={188} y={466} anchor="middle" size={12}>ACS712</Label>
        </g>
        <path className={wire} d={`M140 476 H90`} style={sig("#e5534b")} />
        <Label x={86} y={462} anchor="end" size={11} tone="text-base-content/60">
          to charge controller
        </Label>
        <path className={wire} d={`M236 452 H262 V420 H330`} style={sig("#e7e2d6")} />
        <path className={wire} d={zigH(330, 380, 420, 4, 5)} />
        <Label x={355} y={440} anchor="middle" size={11}>10 kΩ</Label>
        <path className={wire} d={`M380 420 H390 V366 H400`} style={sig("#e7e2d6")} />
        <circle cx="390" cy="420" r="3.5" className="fill-current" />
        <path className={wire} d={zigV(390, 420, 480, 4, 5)} />
        <Label x={370} y={474} anchor="end" size={11}>20 kΩ</Label>
        <path className={wire} d={`M390 480 V${GND}`} />

        {/* Relay <- GPIO26 */}
        <path className={wire} d={`M570 186 H660`} style={sig("#4cc38a")} />
        <g className="sch-part">
          <rect x="660" y="150" width="130" height="72" rx="8" className="fill-secondary/15 stroke-secondary/60" />
          <Label x={725} y={180} anchor="middle" size={13}>Relay</Label>
          <Label x={725} y={200} anchor="middle" size={11} tone="text-base-content/60">
            COM, NO solar, NC grid
          </Label>
        </g>
        <path className={wire} d={`M530 118 V96 H700 V150`} style={sig("#e5534b")} />
        <path className={wire} d={`M760 222 V${GND}`} />

        {/* LEDs <- GPIO25, 27, 13 */}
        {[
          [276, "#4cc38a", "green"],
          [316, "#f0b429", "yellow"],
          [356, "#e5534b", "red"],
        ].map(([y, color, name]) => (
          <g key={name}>
            <path className={wire} d={zigH(570, 650, y, 4, 5)} style={sig(color)} />
            <path className={wire} d={`M650 ${y} H690`} style={sig(color)} />
            <g className="sch-part">
              <path d={`M690 ${y - 10} L708 ${y} L690 ${y + 10} Z`} style={{ fill: color }} />
              <path d={`M708 ${y - 10} V${y + 10}`} className="stroke-base-content/70" />
              <path
                d={`M700 ${y - 14} l8 -8 m-5 0 h5 v5 M708 ${y - 14} l8 -8 m-5 0 h5 v5`}
                className="fill-none"
                style={{ stroke: color }}
              />
            </g>
            <path className={wire} d={`M708 ${y} H820`} />
          </g>
        ))}
        <Label x={610} y={262} anchor="middle" size={11}>220 Ω</Label>
        <path className={wire} d={`M820 276 V${GND}`} />

        {/* flowing signal overlays */}
        <g className="sch-flow" fill="none" strokeWidth="2.5">
          <path className="wire-flow" d="M250 186 H400" stroke="#f4a23c" />
          <path className="wire-flow" d="M366 246 H400" stroke="#6e92f0" />
          <path className="wire-flow" d="M300 306 H400" stroke="#b9a4e8" />
          <path className="wire-flow" d="M390 366 H400" stroke="#e7e2d6" />
          <path className="wire-flow" d="M570 186 H660" stroke="#4cc38a" />
        </g>
      </svg>
    </div>
  );
}
