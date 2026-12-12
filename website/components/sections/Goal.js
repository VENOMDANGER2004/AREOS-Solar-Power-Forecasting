"use client";
import Spotlight from "@/components/ui/Spotlight";
import Reveal from "@/components/ui/Reveal";
import Clock from "./Clock";
import { DECISIONS, slotAt } from "@/lib/data";

const RULES = {
  2: { rule: "Rooftop solar covers the whole household load.", action: "Run the house on solar and charge the battery with the surplus." },
  1: { rule: "Solar covers at least a quarter of the load, but not all of it.", action: "Use solar first and top up from the grid." },
  0: { rule: "Solar covers less than a quarter of the load.", action: "Draw from the grid and keep the battery for later." },
};

export default function Goal() {
  const at = slotAt(390);
  return (
    <section id="goal" data-clock="06:30" tabIndex={-1} aria-labelledby="goal-title" className="section-pad relative overflow-hidden">
      <Spotlight className="-left-24 -top-40 md:-top-24 md:left-10" />
      <div className="relative mx-auto grid max-w-7xl gap-14 lg:grid-cols-[1.1fr_1fr] lg:gap-20">
        <div>
          <Clock time="06:30">First usable light. The plant is making {at.actual.toFixed(1)} MW and climbing.</Clock>
          <Reveal id="goal-title" className="display-tight text-[clamp(2.25rem,5.4vw,4.5rem)]">
            Sunlight is free. Knowing how much you will get is the hard part.
          </Reveal>
          <div className="measure mt-8 space-y-4 text-base-content/80">
            <p>
              Solar output changes through the day with the sun&apos;s angle, the heat of the panels and every passing
              cloud. A home that cannot see those changes coming either wastes what its panels make or pulls power from
              the grid when it did not need to.
            </p>
            <p>
              AREOS predicts a solar plant&apos;s output from weather-sensor readings with machine learning, then turns
              each prediction into one of three decisions for the house. The aim is simple: use more of the sun, waste
              less of it, and lean on the grid only when the sun really is not enough.
            </p>
          </div>
        </div>

        <div className="self-end">
          <h3 className="mb-5 text-sm text-mist">The three decisions, every 15 minutes</h3>
          <ul className="divide-y divide-base-content/10 border-y border-base-content/10">
            {[2, 1, 0].map((code) => {
              const d = DECISIONS[code];
              return (
                <li key={code} className="grid grid-cols-[auto_1fr] gap-x-4 py-6">
                  <span
                    aria-hidden="true"
                    className="mt-2 size-3 rounded-full"
                    style={{ background: d.color, boxShadow: `0 0 14px ${d.color}` }}
                  />
                  <div>
                    <p className="display-tight text-xl">{d.label}</p>
                    <p className="mt-1 text-[0.9375rem] text-base-content/85">{RULES[code].rule}</p>
                    <p className="mt-1 text-[0.9375rem] text-mist">{RULES[code].action}</p>
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="mt-5 text-xs leading-relaxed text-mist">
            Thresholds come from <code className="text-base-content/80">energy_decision()</code> in the repository, for
            a 3 kW rooftop system and a 1.2 kW household load. The LED colours match the board.
          </p>
        </div>
      </div>
    </section>
  );
}
