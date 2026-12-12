# AREOS website

The project site for AREOS. Scrolling moves the reader through one real day at the solar plant,
15 June 2020, from before sunrise to after sunset. The sky, the sun and the readout in the corner
follow the held-out data for each 15-minute slot, so the reader sees the plant's real output next to
the model's prediction while reading about the project.

Sections: Goal, Circuit (3D model, schematic, pin map), Build (the eight pipeline stages with
figures), Results (held-out week, interactive chart, model tables), Slides (the presentation),
Impact, What comes next, Credits.

## Stack

| Part | Used for |
|---|---|
| Next.js 16 (App Router), React 19, JavaScript | Static export, every page prerendered to HTML |
| Three.js | The plant at dawn-to-dusk behind the page: tracker rows that follow the sun, sky shader, light driven by measured irradiance |
| Babylon.js | The interactive 3D model of the ESP32 node, with clickable parts and signal pulses on the wires |
| GSAP (ScrollTrigger, ScrollSmoother, SplitText, DrawSVG) | Scroll-linked day clock, pinned opening shot and build strip, heading reveals, the self-drawing schematic and chart |
| Aceternity UI patterns | Spotlight, Tracing Beam, 3D Card and Text Generate, rebuilt on GSAP so the site has one animation engine |
| daisyUI 5 + Tailwind CSS 4 | Theme (a night theme and a light "noon" theme), buttons, tabs, tables, modal, collapse, dropdown |
| Spline (optional) | A Spline scene in the Impact section when `NEXT_PUBLIC_SPLINE_SCENE` is set |

## Run it

```bash
cd website
npm install
npm run dev        # http://localhost:3000
npm run build      # static site in website/out
```

Node.js 20.9 or newer.

## Deploy on Vercel

1. Vercel → Add New → Project → import `AREOS-Solar-Power-Forecasting`.
2. Set **Root Directory** to `website`. The framework is detected as Next.js; keep the defaults.
3. Deploy.

Optional: to show a Spline scene, make one at spline.design, choose Export → Code, copy the
`scene.splinecode` URL and add it as the environment variable `NEXT_PUBLIC_SPLINE_SCENE`, then redeploy.

## How it stays smooth

* **Text first.** The page is static HTML. The Three.js scene loads in idle time after first paint;
  the CSS sky behind it is the fallback when WebGL is missing.
* **Heavy 3D only when needed.** Babylon.js downloads when the circuit section is 400 px away, and
  Spline only when a scene is configured.
* **On-demand rendering.** The sky renders a frame only when the time of day changes or the camera
  is still easing; a continuous loop runs only while the opening shot is on screen. The Babylon loop
  runs only while its canvas is visible. Both stop when the tab is hidden.
* **No React re-renders on scroll.** Scroll writes the time of day to a small store; the sky, the
  readout and the LEDs read it and write to the DOM or GPU directly.
* **Adaptive quality.** Device pixel ratio is capped (1.25 on phones, 1.75 on desktop), shadows and
  antialiasing are off on phones, and the resolution steps down if frames get slow.
* **Smooth scroll on desktop only.** ScrollSmoother is used with a mouse or trackpad; touch screens
  keep native scrolling.
* **Reduced motion respected.** With the system setting on, there is no smoothing, pinning, camera
  drift or text animation, and every section is fully visible.

## Data and assets

`scripts/prepare_assets.py` rebuilds everything in `lib/data/` and `public/` from the repository's
reports and the presentation PDF:

```bash
python scripts/prepare_assets.py --pdf path/to/IOT_PROJECT.pdf
```

It needs `reports/holdout_predictions.csv` and `data/raw/` (run `areos_pipeline.py` first).
