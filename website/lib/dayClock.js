// A tiny store for the page's time of day (minutes after midnight).
// Scroll writes it once per frame; the 3D sky, HUD and LEDs read it without React re-renders.
const listeners = new Set();
let minutes = 315;

export const dayClock = {
  get: () => minutes,
  set(value) {
    if (Math.abs(value - minutes) < 0.01) return;
    minutes = value;
    listeners.forEach((fn) => fn(minutes));
  },
  subscribe(fn) {
    listeners.add(fn);
    fn(minutes);
    return () => listeners.delete(fn);
  },
};

export const toMinutes = (hhmm) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

export const formatClock = (mins) => {
  const m = Math.max(0, Math.min(24 * 60 - 1, Math.floor(mins)));
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};
