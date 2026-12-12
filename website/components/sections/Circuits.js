"use client";
import { useId, useState } from "react";
import Reveal from "@/components/ui/Reveal";
import Clock from "./Clock";
import CircuitViewer from "@/components/circuit/CircuitViewer";
import Schematic from "@/components/circuit/Schematic";
import { PARTS, PINS, SAFETY } from "@/lib/hardware";
import { FIRMWARE_URL } from "@/lib/site";
import { cn } from "@/lib/cn";

const TABS = [
  { id: "model", label: "3D model" },
  { id: "schematic", label: "Schematic" },
  { id: "pins", label: "Pin map" },
];

export default function Circuits() {
  const [tab, setTab] = useState("model");
  const [selected, setSelected] = useState("esp32");
  const base = useId();
  const part = PARTS.find((p) => p.id === selected);

  return (
    <section id="circuit" data-clock="08:00" tabIndex={-1} aria-labelledby="circuit-title" className="section-pad relative">
      <div className="mx-auto max-w-7xl">
        <Clock time="08:00">Panels at full tilt toward the morning sun</Clock>
        <div className="grid gap-10 lg:grid-cols-[1fr_1.1fr] lg:items-end">
          <Reveal id="circuit-title" className="display-tight text-[clamp(2.25rem,5vw,4.25rem)]">
            The sensor node that runs the model on its own
          </Reveal>
          <p className="measure text-base-content/80">
            For a home, AREOS fits on an ESP32. It reads light, temperature, panel voltage and current every two seconds,
            averages them every 15 minutes, and runs the trained model on the board. No server is needed to make a
            decision. The LEDs below follow the decision for the time of day you have scrolled to.
          </p>
        </div>

        <div role="tablist" aria-label="Circuit views" className="tabs tabs-box mt-12 w-fit bg-base-100/60 backdrop-blur">
          {TABS.map((t) => (
            <button
              key={t.id}
              role="tab"
              type="button"
              id={`${base}-${t.id}-tab`}
              aria-selected={tab === t.id}
              aria-controls={`${base}-${t.id}`}
              className={cn("tab", tab === t.id && "tab-active")}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="mt-6">
          <div
            id={`${base}-model`}
            role="tabpanel"
            aria-labelledby={`${base}-model-tab`}
            hidden={tab !== "model"}
            className="grid gap-6 lg:grid-cols-[1.6fr_1fr]"
          >
            <CircuitViewer selected={selected} onSelect={setSelected} />
            <div className="panel flex flex-col p-6">
              {part ? (
                <>
                  <p className="text-sm text-mist">{part.role}</p>
                  <h3 className="display-tight mt-1 text-2xl">{part.name}</h3>
                  <p className="mt-3 text-[0.9375rem] text-base-content/80">{part.detail}</p>
                  <p className="mt-4 text-sm">
                    <span className="text-mist">Connects to </span>
                    <span className="num font-medium">{part.pins}</span>
                  </p>
                </>
              ) : (
                <p className="text-base-content/80">Pick a part in the model or from the list to see what it does.</p>
              )}
              <ul className="mt-auto flex flex-wrap gap-2 pt-6" aria-label="Parts">
                {PARTS.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => setSelected(p.id)}
                      aria-pressed={selected === p.id}
                      className={cn("btn btn-xs", selected === p.id ? "btn-primary" : "btn-ghost border-base-content/15")}
                    >
                      {p.role}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div
            id={`${base}-schematic`}
            role="tabpanel"
            aria-labelledby={`${base}-schematic-tab`}
            hidden={tab !== "schematic"}
            className="panel p-4 sm:p-6"
          >
            {tab === "schematic" && <Schematic />}
            <p className="mt-3 text-xs text-mist sm:hidden">Swipe sideways to see the whole schematic.</p>
          </div>

          <div
            id={`${base}-pins`}
            role="tabpanel"
            aria-labelledby={`${base}-pins-tab`}
            hidden={tab !== "pins"}
            className="panel overflow-x-auto p-2 sm:p-4"
          >
            <table className="table">
              <thead>
                <tr>
                  <th>ESP32 pin</th>
                  <th>Connects to</th>
                  <th>Notes</th>
                </tr>
              </thead>
              <tbody>
                {PINS.map(([pin, to, note]) => (
                  <tr key={pin} className="hover:bg-base-content/5">
                    <td className="num whitespace-nowrap font-medium">{pin}</td>
                    <td>{to}</td>
                    <td className="text-base-content/70">{note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="mt-12 grid gap-8 lg:grid-cols-[1fr_2fr]">
          <h3 className="display-tight text-xl">Rules that protect the board</h3>
          <ul className="grid gap-4 sm:grid-cols-3">
            {SAFETY.map((s) => (
              <li key={s} className="border-l-2 border-sun/70 pl-4 text-[0.9375rem] text-base-content/80">
                {s}
              </li>
            ))}
          </ul>
        </div>
        <p className="mt-8 text-sm text-mist">
          The firmware compiles and was run against a simulated day with a noon cloud and a dirty-panel fault. It has
          not yet run on a physical board.{" "}
          <a href={FIRMWARE_URL} target="_blank" rel="noreferrer" className="link link-hover text-base-content">
            Read the firmware
          </a>
        </p>
      </div>
    </section>
  );
}
