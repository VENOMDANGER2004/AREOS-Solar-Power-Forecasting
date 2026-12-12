import heldout from "./data/heldout.json";
import metrics from "./data/metrics.json";
import { toMinutes } from "./dayClock";

export { metrics };

export const DECISIONS = [
  { code: 0, key: "GRID ONLY", label: "Grid only", led: "red", tone: "error", color: "#e5534b" },
  { code: 1, key: "HYBRID", label: "Hybrid", led: "yellow", tone: "warning", color: "#f0b429" },
  { code: 2, key: "SOLAR PRIORITY", label: "Solar priority", led: "green", tone: "success", color: "#4cc38a" },
];

const toRow = (r) => ({
  time: r[0],
  minutes: toMinutes(r[0]),
  irr: r[1],
  ambient: r[2],
  module: r[3],
  actual: r[4],
  pred: r[5],
  p10: r[6],
  p90: r[7],
  decision: r[8],
  decisionTrue: r[9],
});

export const DAYS = heldout.days.map((d) => ({ date: d.date, label: d.label, rows: d.rows.map(toRow) }));
export const HERO_DAY = DAYS.find((d) => d.date === heldout.heroDate) ?? DAYS[0];

const NIGHT = { irr: 0, actual: 0, pred: 0, p10: 0, p90: 0, decision: 0, decisionTrue: 0, night: true };

/** The held-out reading for a time of day on the hero day (15-minute slots, night outside daylight). */
export function slotAt(minutes, day = HERO_DAY) {
  const rows = day.rows;
  if (minutes < rows[0].minutes || minutes >= rows[rows.length - 1].minutes + 15) {
    return { ...NIGHT, time: null, minutes };
  }
  let i = Math.floor((minutes - rows[0].minutes) / 15);
  i = Math.max(0, Math.min(rows.length - 1, i));
  return rows[i];
}

/** Hours the model chose each decision across the held-out week (daylight slots, 15 min each). */
export const WEEK = (() => {
  const hours = [0, 0, 0];
  let match = 0;
  let total = 0;
  let falseSolar = 0;
  for (const d of DAYS) {
    for (const r of d.rows) {
      hours[r.decision] += 0.25;
      total += 1;
      if (r.decision === r.decisionTrue) match += 1;
      if (r.decision === 2 && r.decisionTrue !== 2) falseSolar += 1;
    }
  }
  return { hours, match, total, falseSolar, days: DAYS.length };
})();

export const FINAL = metrics.holdout["AREOS final: SVR (RBF)"];
export const IOT = metrics.holdout["AREOS IoT (LDR + DHT11 inputs only)"];
export const PLANT_CAPACITY_MW = 28.8;

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "2020-06-15" -> "15 June 2020" */
export const longDate = (iso) => {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
};
export const HERO_DATE_LONG = longDate(HERO_DAY.date);
