import { REPO_URL, NOTEBOOK_URL, DATASET_URL, FIRMWARE_URL } from "@/lib/site";

const LINKS = [
  ["Source code", REPO_URL],
  ["Executed notebook", NOTEBOOK_URL],
  ["ESP32 firmware", FIRMWARE_URL],
  ["Dataset on Kaggle", DATASET_URL],
];

export default function Footer() {
  return (
    <footer id="credits" data-clock="19:15" tabIndex={-1} className="relative px-[clamp(1.25rem,5vw,4rem)] pb-40 pt-32 sm:pb-24">
      <div className="mx-auto max-w-7xl">
        <p className="clockstamp text-[clamp(3rem,7vw,5.5rem)] text-base-content/90">19:15</p>
        <p className="display mt-6 text-[clamp(3.5rem,14vw,11rem)] leading-[0.85] tracking-[-0.04em]">AREOS</p>
        <div className="mt-14 grid gap-12 border-t border-base-content/15 pt-10 md:grid-cols-3">
          <div>
            <h2 className="text-sm text-mist">Credits</h2>
            <p className="mt-3 text-base-content/85">
              A group project at Thapar Institute of Engineering and Technology, Patiala.
            </p>
            <p className="mt-4 text-sm text-mist">Wiring and programming</p>
            <ul className="mt-1 text-base-content/85">
              <li>Vaibhav Sharma</li>
              <li>Pranshu Jain</li>
            </ul>
          </div>
          <div>
            <h2 className="text-sm text-mist">Links</h2>
            <ul className="mt-3 space-y-2">
              {LINKS.map(([label, href]) => (
                <li key={label}>
                  <a href={href} target="_blank" rel="noreferrer" className="link link-hover text-base-content/85">
                    {label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h2 className="text-sm text-mist">Data and tools</h2>
            <p className="mt-3 text-base-content/85">
              Solar Power Generation Data by Ani Kannal, Kaggle. Every number on this page comes from the pipeline in
              the repository.
            </p>
            <p className="mt-2 text-sm text-mist">
              Built with Next.js, React, Three.js, Babylon.js, GSAP, Tailwind CSS and daisyUI.
            </p>
          </div>
        </div>
      </div>
    </footer>
  );
}
