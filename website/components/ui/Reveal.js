"use client";
import { useRef } from "react";
import { gsap, SplitText, useGSAP } from "@/lib/gsap";

/**
 * Section heading reveal: each line rises out of a mask once. One orchestrated move per
 * heading instead of every element fading in on its own. Lines re-split when fonts load or
 * the width changes, so the masks always match the real line breaks.
 */
export default function Reveal({ children, as: Tag = "h2", className, id }) {
  const ref = useRef(null);

  useGSAP(
    () => {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      let played = false;
      const split = SplitText.create(ref.current, {
        type: "lines",
        mask: "lines",
        aria: "auto",
        autoSplit: true,
        onSplit(self) {
          if (played) return;
          return gsap.from(self.lines, {
            yPercent: 110,
            duration: 1.1,
            stagger: 0.09,
            ease: "expo.out",
            onComplete: () => (played = true),
            scrollTrigger: { trigger: ref.current, start: "top 88%", once: true },
          });
        },
      });
      return () => split.revert();
    },
    { scope: ref }
  );

  return (
    <Tag ref={ref} id={id} className={className}>
      {children}
    </Tag>
  );
}
