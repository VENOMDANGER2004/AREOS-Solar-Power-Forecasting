"use client";
import { useRef } from "react";
import { gsap, useGSAP } from "@/lib/gsap";
import { cn } from "@/lib/cn";

/**
 * 3D card, after the Aceternity UI "3D Card Effect": the card turns toward the pointer and
 * children marked data-depth lift off the surface. Only on devices with a precise pointer.
 */
export default function TiltCard({ children, className, max = 8, as: Tag = "div", ...rest }) {
  const ref = useRef(null);

  useGSAP(
    (ctx, contextSafe) => {
      const el = ref.current;
      if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      gsap.set(el, { transformPerspective: 900, transformStyle: "preserve-3d" });
      const rx = gsap.quickTo(el, "rotationX", { duration: 0.5, ease: "power3.out" });
      const ry = gsap.quickTo(el, "rotationY", { duration: 0.5, ease: "power3.out" });
      const layers = gsap.utils.toArray("[data-depth]", el);

      const move = contextSafe((e) => {
        const r = el.getBoundingClientRect();
        const px = (e.clientX - r.left) / r.width - 0.5;
        const py = (e.clientY - r.top) / r.height - 0.5;
        rx(-py * max);
        ry(px * max);
      });
      const enter = contextSafe(() =>
        layers.forEach((l) => gsap.to(l, { z: Number(l.dataset.depth), duration: 0.5 }))
      );
      const leave = contextSafe(() => {
        rx(0);
        ry(0);
        layers.forEach((l) => gsap.to(l, { z: 0, duration: 0.5 }));
      });
      el.addEventListener("pointermove", move);
      el.addEventListener("pointerenter", enter);
      el.addEventListener("pointerleave", leave);
      return () => {
        el.removeEventListener("pointermove", move);
        el.removeEventListener("pointerenter", enter);
        el.removeEventListener("pointerleave", leave);
      };
    },
    { scope: ref }
  );

  return (
    <Tag ref={ref} className={cn("will-change-transform", className)} {...rest}>
      {children}
    </Tag>
  );
}
