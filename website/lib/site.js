export const REPO_URL = "https://github.com/VENOMDANGER2004/AREOS-Solar-Power-Forecasting";
export const NOTEBOOK_URL = `${REPO_URL}/blob/main/notebooks/AREOS_Solar_Power_Forecasting.ipynb`;
export const FIRMWARE_URL = `${REPO_URL}/tree/main/esp32/areos_esp32`;
export const DATASET_URL = "https://www.kaggle.com/datasets/anikannal/solar-power-generation-data";
export const SPLINE_SCENE = process.env.NEXT_PUBLIC_SPLINE_SCENE || "";

/** Sections in page order. `clock` is the time of day the HUD shows when the section arrives. */
export const SECTIONS = [
  { id: "top", label: "Start", clock: "05:15" },
  { id: "goal", label: "Goal", clock: "06:30" },
  { id: "circuit", label: "Circuit", clock: "08:00" },
  { id: "built", label: "Build", clock: "10:00" },
  { id: "results", label: "Results", clock: "12:15" },
  { id: "slides", label: "Slides", clock: "14:00" },
  { id: "impact", label: "Impact", clock: "16:30" },
  { id: "next", label: "Next", clock: "18:30" },
  { id: "credits", label: "Credits", clock: "19:15" },
];
