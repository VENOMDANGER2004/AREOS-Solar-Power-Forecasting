"use client";
import Reveal from "@/components/ui/Reveal";
import Clock from "./Clock";
import DayChart from "@/components/results/DayChart";
import { metrics, FINAL, WEEK } from "@/lib/data";

const MODEL_ROWS = [
  ["AREOS final: SVR (RBF)", "AREOS final, SVR tuned with the overfitting guard"],
  ["AREOS IoT (LDR + DHT11 inputs only)", "AREOS IoT, only the ESP32's sensors"],
  ["Previous version (unconstrained tree ensemble)", "Previous version, unconstrained tree ensemble"],
  ["AREOS v1 (GBR, 4 features)", "First prototype, gradient boosting on 4 features"],
  ["Linear (irradiance only)", "Physics baseline, linear on irradiance"],
];

export default function Results() {
  const tuning = Object.entries(metrics.tuning);
  const fc = metrics.forecast;
  return (
    <section id="results" data-clock="12:15" tabIndex={-1} aria-labelledby="results-title" className="relative px-2 sm:px-4">
      <div
        data-theme="noon"
        className="section-pad relative mx-auto max-w-[96rem] rounded-[1.75rem] bg-base-100 text-base-content shadow-[0_40px_120px_-40px_rgb(0_0_0/0.6)]"
      >
        <div className="mx-auto max-w-7xl">
          <Clock time="12:15">
            A cloud crosses the plant. Output falls from 20.6 to 13.3 MW in one slot, and the prediction falls with it.
          </Clock>
          <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr] lg:items-end">
            <Reveal id="results-title" className="display-tight text-[clamp(2.25rem,5vw,4.25rem)]">
              Tested on a week it had never seen
            </Reveal>
            <p className="measure text-base-content/75">
              Every number here is on the held-out week, 11 to 17 June 2020. It was set aside before any training, tuning
              or model choice, and opened once at the end.
            </p>
          </div>

          <div className="mt-14 grid gap-10 border-y border-base-content/10 py-10 lg:grid-cols-[1.1fr_2fr] lg:items-center">
            <div>
              <p className="text-[clamp(4.5rem,11vw,8.5rem)] font-semibold leading-none tracking-tight">
                {FINAL["held-out R2"].toFixed(3)}
              </p>
              <p className="mt-3 text-base-content/70">R² on the held-out week: the share of the change in output the model explains</p>
            </div>
            <dl className="grid grid-cols-2 gap-x-8 gap-y-6 sm:grid-cols-4">
              <div>
                <dt className="text-sm text-base-content/65">Accuracy, 1 − WAPE</dt>
                <dd className="mt-1 text-3xl font-semibold">{FINAL["Accuracy (1-WAPE, %)"].toFixed(1)} %</dd>
              </div>
              <div>
                <dt className="text-sm text-base-content/65">Mean error</dt>
                <dd className="mt-1 text-3xl font-semibold">{Math.round(FINAL["MAE (kW)"])} kW</dd>
                <dd className="text-sm text-base-content/60">on a 29 MW peak</dd>
              </div>
              <div>
                <dt className="text-sm text-base-content/65">Train vs validation gap</dt>
                <dd className="mt-1 text-3xl font-semibold">{metrics.cv_day_grouped.gap}</dd>
                <dd className="text-sm text-base-content/60">limit was 0.003</dd>
              </div>
              <div>
                <dt className="text-sm text-base-content/65">Decisions right</dt>
                <dd className="mt-1 text-3xl font-semibold">{((100 * WEEK.match) / WEEK.total).toFixed(1)} %</dd>
                <dd className="text-sm text-base-content/60">
                  {WEEK.match} of {WEEK.total} slots
                </dd>
              </div>
            </dl>
          </div>

          <div className="mt-12">
            <h3 className="display-tight text-2xl">Each held-out day, slot by slot</h3>
            <p className="mt-2 max-w-[70ch] text-base-content/70">
              Point at the chart, or focus it and use the arrow keys, to read any 15-minute slot. The strip underneath is
              the decision AREOS made for the house.
            </p>
            <div className="mt-6">
              <DayChart />
            </div>
          </div>

          <div className="mt-16 grid gap-12 lg:grid-cols-[1.25fr_1fr]">
            <div>
              <h3 className="display-tight text-2xl">Against earlier versions and a baseline</h3>
              <div className="mt-5 overflow-x-auto">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Model</th>
                      <th className="text-right">Train R²</th>
                      <th className="text-right">Held-out R²</th>
                      <th className="text-right">Accuracy</th>
                    </tr>
                  </thead>
                  <tbody className="num">
                    {MODEL_ROWS.map(([key, label], i) => {
                      const m = metrics.holdout[key];
                      return (
                        <tr key={key} className={i === 0 ? "font-semibold" : undefined}>
                          <td className="font-sans">{label}</td>
                          <td className="text-right">{m["train R2"].toFixed(3)}</td>
                          <td className="text-right">{m["held-out R2"].toFixed(3)}</td>
                          <td className="text-right">{m["Accuracy (1-WAPE, %)"].toFixed(1)} %</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className="mt-4 text-sm text-base-content/65">
                The old tree ensemble scored 0.998 on its own training data and lower on the test week, the pattern of
                overfitting. The final model trains at 0.990 and tests at 0.995. A test score this close to the training
                score is what a model that generalises looks like; the small difference is ordinary variation between
                weeks.
              </p>
            </div>

            <div className="space-y-12">
              <div>
                <h3 className="display-tight text-2xl">The overfitting guard</h3>
                <div className="mt-5 overflow-x-auto">
                  <table className="table table-sm">
                    <thead>
                      <tr>
                        <th>Family</th>
                        <th className="text-right">Gap</th>
                        <th className="text-right">Passed</th>
                        <th className="text-right">Val. MAE</th>
                      </tr>
                    </thead>
                    <tbody className="num">
                      {tuning.map(([name, t]) => (
                        <tr key={name}>
                          <td className="font-sans">{name.replace(" (monotonic)", ", monotonic")}</td>
                          <td className="text-right">{t.gap.toFixed(4)}</td>
                          <td className="text-right">{t.passing}</td>
                          <td className="text-right">{Math.round(t["validation MAE (kW)"])} kW</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="mt-3 text-sm text-base-content/65">
                  Of 40 settings per family, only those with a train-minus-validation R² gap at or under 0.003 could be
                  picked. Gradient boosting passed in just 3 of 40.
                </p>
              </div>

              <div>
                <h3 className="display-tight text-2xl">Looking ahead</h3>
                <div className="mt-5 overflow-x-auto">
                  <table className="table table-sm">
                    <thead>
                      <tr>
                        <th>Horizon</th>
                        <th className="text-right">R² AREOS</th>
                        <th className="text-right">R² persistence</th>
                        <th className="text-right">Error cut</th>
                      </tr>
                    </thead>
                    <tbody className="num">
                      {Object.entries(fc).map(([mins, f]) => (
                        <tr key={mins}>
                          <td>{mins} min</td>
                          <td className="text-right">{f["R2 model"].toFixed(2)}</td>
                          <td className="text-right">{f["R2 smart persistence"].toFixed(2)}</td>
                          <td className="text-right">{Math.round(f["skill vs smart persistence"] * 100)} %</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="mt-3 text-sm text-base-content/65">
                  Forecasting the output 15 minutes to 2 hours ahead is harder because ground sensors cannot see a cloud
                  coming. AREOS still beats smart persistence, the usual baseline, at every horizon.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
