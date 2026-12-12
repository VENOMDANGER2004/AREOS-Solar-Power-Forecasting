"use client";
import Reveal from "@/components/ui/Reveal";
import TracingBeam from "@/components/ui/TracingBeam";
import Clock from "./Clock";

const NEXT = [
  {
    title: "Learn every season",
    now: "The model has seen 34 days of May and June at one plant. Monsoon cloud and winter sun angles are missing.",
    next: "Collect a full year and retrain, keeping a held-out month per season.",
  },
  {
    title: "Work at a second site",
    now: "Trained on Plant 1 and tested on Plant 2, the model reaches an R² of about 0.70, against 0.80 to 0.86 when Plant 2 is modelled on its own data.",
    next: "Calibrate per site, then train one model across both plants.",
  },
  {
    title: "Run on a real board",
    now: "The ESP32 node has only run against a simulated day, and an LDR is a rough light sensor.",
    next: "Field-test it beside a reference cell, and try a BH1750 light sensor behind a diffuser.",
  },
  {
    title: "See clouds coming",
    now: "Ground sensors cannot see an approaching cloud, so an hour ahead the forecast R² drops to 0.76.",
    next: "Add satellite or sky-camera cloud data for longer, sharper forecasts.",
  },
  {
    title: "Know the battery",
    now: "Decisions look at solar output and household load only.",
    next: "Add the battery's state of charge and the electricity tariff to the decision.",
  },
  {
    title: "Keep learning on the device",
    now: "The board already logs every 15-minute slot as CSV.",
    next: "Retrain on those logs and push model updates over the air, with a live dashboard over MQTT.",
  },
];

export default function Improvements() {
  return (
    <section id="next" data-clock="18:30" tabIndex={-1} aria-labelledby="next-title" className="section-pad relative">
      <div className="mx-auto grid max-w-7xl gap-14 lg:grid-cols-[1fr_1.3fr]">
        <div className="lg:sticky lg:top-28 lg:self-start">
          <Clock time="18:30">Last light. Output is under 0.1 MW and the house is back on the grid.</Clock>
          <Reveal id="next-title" className="display-tight text-[clamp(2.25rem,5vw,4.25rem)]">
            What comes next
          </Reveal>
          <p className="measure mt-6 text-base-content/80">
            The model is strong on the data it has. These are the limits we know about, and the work that would remove
            each one.
          </p>
        </div>
        <TracingBeam>
          <ol className="space-y-12">
            {NEXT.map((n) => (
              <li key={n.title}>
                <h3 className="display-tight text-2xl">{n.title}</h3>
                <p className="mt-3 text-[0.9375rem] text-base-content/70">
                  <span className="text-base-content/90">Now. </span>
                  {n.now}
                </p>
                <p className="mt-2 text-[0.9375rem] text-base-content/70">
                  <span className="text-sun">Next. </span>
                  {n.next}
                </p>
              </li>
            ))}
          </ol>
        </TracingBeam>
      </div>
    </section>
  );
}
