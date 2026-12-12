"use client";
import { useRef } from "react";
import { gsap, SplitText, useGSAP } from "@/lib/gsap";
import { cn } from "@/lib/cn";

/**
 * Text generate effect, after the Aceternity UI component: words resolve from a blur one after
 * another. Runs once, after `delay` seconds, when the text first enters the viewport.
 */
export default function TextGenerate({ children, className, delay = 0, as: Tag = "p" }) {
  const ref = useRef(null);

  useGSAP(
    () => {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const split = SplitText.create(ref.current, { type: "words", aria: "auto" });
      gsap.from(split.words, {
        opacity: 0,
        filter: "blur(8px)",
        y: 6,
        duration: 0.7,
        stagger: 0.045,
        delay,
        ease: "power2.out",
        scrollTrigger: { trigger: ref.current, start: "top 90%", once: true },
      });
      return () => split.revert();
    },
    { scope: ref }
  );

  return (
    <Tag ref={ref} className={cn(className)}>
      {children}
    </Tag>
  );
}
