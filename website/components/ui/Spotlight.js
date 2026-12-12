"use client";
import { useRef } from "react";
import { gsap, useGSAP } from "@/lib/gsap";
import { cn } from "@/lib/cn";

/**
 * Spotlight, after the Aceternity UI component of the same name: a soft, blurred beam that
 * sweeps in once when its section enters the viewport. Here it is the first light of the day.
 */
export default function Spotlight({ className, fill = "#f4a23c" }) {
  const ref = useRef(null);

  useGSAP(
    () => {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        gsap.set(ref.current, { opacity: 0.55 });
        return;
      }
      gsap.fromTo(
        ref.current,
        { opacity: 0, x: "-12%", y: "-18%", scale: 0.6 },
        {
          opacity: 0.6,
          x: 0,
          y: 0,
          scale: 1,
          duration: 2.2,
          ease: "power2.out",
          scrollTrigger: { trigger: ref.current.parentElement, start: "top 75%" },
        }
      );
    },
    { scope: ref }
  );

  return (
    <svg
      ref={ref}
      aria-hidden="true"
      className={cn("spotlight h-[160%] w-[140%] lg:w-[84%]", className)}
      viewBox="0 0 3787 2842"
      fill="none"
    >
      <g filter="url(#spotlight-blur)">
        <ellipse
          cx="1924.71"
          cy="273.501"
          rx="1924.71"
          ry="273.501"
          transform="matrix(-0.822377 -0.568943 -0.568943 0.822377 3631.88 2291.09)"
          fill={fill}
          fillOpacity="0.21"
        />
      </g>
      <defs>
        <filter
          id="spotlight-blur"
          x="0.860352"
          y="0.838989"
          width="3785.16"
          height="2840.26"
          filterUnits="userSpaceOnUse"
          colorInterpolationFilters="sRGB"
        >
          <feFlood floodOpacity="0" result="BackgroundImageFix" />
          <feBlend mode="normal" in="SourceGraphic" in2="BackgroundImageFix" result="shape" />
          <feGaussianBlur stdDeviation="151" result="effect1_foregroundBlur" />
        </filter>
      </defs>
    </svg>
  );
}
