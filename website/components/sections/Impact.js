"use client";
import Reveal from "@/components/ui/Reveal";
import Clock from "./Clock";
import HouseFlow from "@/components/impact/HouseFlow";
import SplineStage from "@/components/impact/SplineStage";
import { WEEK, DECISIONS, metrics } from "@/lib/data";
import { SPLINE_SCENE } from "@/lib/site";

const POINTS = [
  {
    big: `${((100 * WEEK.match) / WEEK.total).toFixed(1)} %`,
    title: "of decisions match hindsight",
    text: `On the held-out week the decision made from the prediction matched the decision from the real output in ${WEEK.match} of ${WEEK.total} daylight slots.`,
  },
  {
    big: "38 kB",
    title: "is all the model needs",
    text: "The trained model runs on the ESP32 itself, so the house keeps deciding when the internet does not.",
  },
  {
    big: "70 %",
    title: "is the line for a panel check",
    text: "The node compares measured panel power with the model's expectation. Two slots in a row under 70 % raises CHECK PANEL, which catches dust, shade or a loose wire. In the simulated day it caught the dirty-panel fault.",
  },
  {
    big: `${Math.round(metrics.forecast["120"]["skill vs smart persistence"] * 100)} %`,
    title: "less error two hours ahead",
    text: "Compared with smart persistence, the standard baseline, AREOS cuts forecast error at every horizon from 15 minutes to 2 hours.",
  },
];

export default function Impact() {
  const total = WEEK.hours.reduce((a, b) => a + b, 0);
  return (
    <section id="impact" data-clock="16:30" tabIndex={-1} aria-labelledby="impact-title" className="section-pad relative">
      <div className="mx-auto max-w-7xl">
        <Clock time="16:30">The light is going. AREOS has moved the house to hybrid.</Clock>
        <div className="grid gap-6 lg:grid-cols-[1fr_1fr] lg:items-end">
          <Reveal id="impact-title" className="display-tight text-[clamp(2.25rem,5vw,4.25rem)]">
            What it changes for a home
          </Reveal>
          <p className="measure text-base-content/80">
            Scaled to a 3 kW rooftop system, the plant&apos;s predicted output becomes a plan for the house: when to run
            on the sun, when to mix in the grid, and when to save the battery.
          </p>
        </div>

        <div className="mt-12 grid gap-10 lg:grid-cols-[1.2fr_1fr]">
          <div className="panel p-5 sm:p-8">
            {SPLINE_SCENE && <SplineStage className="mb-6 aspect-[16/9] w-full overflow-hidden rounded-box" />}
            <HouseFlow />
          </div>

          <div className="self-center">
            <h3 className="display-tight text-2xl">Seven held-out days, by decision</h3>
            <p className="mt-2 text-base-content/75">
              Daylight hours in each state, from the model&apos;s own predictions for 11 to 17 June 2020.
            </p>
            <div className="mt-6 flex h-7 w-full gap-0.5" role="img" aria-label={`Solar priority ${WEEK.hours[2]} hours, hybrid ${WEEK.hours[1]} hours, grid only ${WEEK.hours[0]} hours`}>
              {[2, 1, 0].map((c) => (
                <div
                  key={c}
                  className="flex items-center rounded-[4px] px-2 text-xs font-semibold text-[#141b33]"
                  style={{ width: `${(100 * WEEK.hours[c]) / total}%`, background: DECISIONS[c].color }}
                >
                  {WEEK.hours[c]} h
                </div>
              ))}
            </div>
            <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-base-content/80">
              {[2, 1, 0].map((c) => (
                <li key={c} className="flex items-center gap-2">
                  <span className="size-2.5 rounded-sm" style={{ background: DECISIONS[c].color }} />
                  {DECISIONS[c].label}
                </li>
              ))}
            </ul>
            <p className="mt-6 text-sm text-mist">
              On these days the house could run fully on solar for about {Math.round(WEEK.hours[2] / WEEK.days)} hours a
              day, and needed the grid alone mostly in the first and last hours of daylight.
            </p>
          </div>
        </div>

        <ul className="mt-20 grid gap-x-12 gap-y-12 sm:grid-cols-2">
          {POINTS.map((p) => (
            <li key={p.title} className="border-t border-base-content/15 pt-6">
              <p className="text-[clamp(2.5rem,5vw,3.75rem)] font-semibold leading-none tracking-tight text-base-content">
                {p.big}
              </p>
              <p className="mt-2 font-medium text-base-content/90">{p.title}</p>
              <p className="mt-2 max-w-[48ch] text-[0.9375rem] text-base-content/75">{p.text}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
