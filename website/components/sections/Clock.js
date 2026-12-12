import { HERO_DAY } from "@/lib/data";

/** Opens each section: the time of day the reader has scrolled to, with what the plant was doing then. */
export default function Clock({ time, children, compact = false }) {
  return (
    <div className={compact ? "mb-5 flex items-end gap-4 lg:mb-3" : "mb-8 flex items-end gap-4"}>
      <span className={`clockstamp text-base-content/90 ${compact ? "text-[clamp(3rem,7vw,5.5rem)] lg:text-[3.5rem]" : "text-[clamp(3rem,7vw,5.5rem)]"}`}>{time}</span>
      <span className="mb-2 max-w-[22ch] text-sm leading-snug text-mist">
        {children ?? `${HERO_DAY.label} 2020`}
      </span>
    </div>
  );
}
