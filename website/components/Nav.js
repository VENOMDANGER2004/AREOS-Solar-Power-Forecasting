"use client";
import { useRef } from "react";
import { gsap, useGSAP } from "@/lib/gsap";
import { REPO_URL, SECTIONS } from "@/lib/site";

const LINKS = SECTIONS.filter((s) => !["top", "credits"].includes(s.id));

export default function Nav() {
  const ref = useRef(null);

  useGSAP(
    () => {
      gsap.to(".nav-progress", {
        scaleX: 1,
        ease: "none",
        scrollTrigger: { start: 0, end: "max", scrub: 0.3 },
      });
    },
    { scope: ref }
  );

  return (
    <header ref={ref} className="fixed inset-x-0 top-0 z-50 bg-gradient-to-b from-[#0b1126]/85 via-[#0b1126]/40 to-transparent">
      <div className="nav-progress h-0.5 origin-left scale-x-0 bg-sun" />
      <nav
        aria-label="Sections"
        className="mx-auto flex items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-10"
      >
        <a href="#top" className="display text-lg tracking-tight text-base-content">
          AREOS
        </a>
        <ul className="hidden items-center gap-1 lg:flex">
          {LINKS.map((s) => (
            <li key={s.id}>
              <a
                href={`#${s.id}`}
                className="rounded-field px-3 py-1.5 text-sm text-base-content/75 transition-colors hover:bg-base-content/10 hover:text-base-content"
              >
                {s.label}
              </a>
            </li>
          ))}
        </ul>
        <div className="flex items-center gap-2">
          <a href={REPO_URL} target="_blank" rel="noreferrer" className="btn btn-sm btn-ghost hidden sm:inline-flex">
            GitHub
          </a>
          <div className="dropdown dropdown-end lg:hidden">
            <div tabIndex={0} role="button" className="btn btn-sm btn-ghost" aria-label="Open section menu">
              Menu
            </div>
            <ul tabIndex={0} className="menu dropdown-content z-10 mt-2 w-52 rounded-box bg-base-200 p-2 shadow-lg">
              {LINKS.map((s) => (
                <li key={s.id}>
                  <a href={`#${s.id}`}>
                    <span className="num text-mist">{s.clock}</span>
                    {s.label}
                  </a>
                </li>
              ))}
              <li>
                <a href={REPO_URL} target="_blank" rel="noreferrer">
                  GitHub repository
                </a>
              </li>
            </ul>
          </div>
        </div>
      </nav>
    </header>
  );
}
