// The build pipeline, in the order it runs in areos_pipeline.py.
export const STEPS = [
  {
    title: "Collect",
    stat: "68,778 readings",
    text: "Plant 1 of the Kaggle solar dataset: 34 days from 15 May to 17 June 2020, 22 inverters and one weather station, every 15 minutes.",
    figure: "04_timeseries",
    alt: "Plant output and irradiance over the 34 days",
  },
  {
    title: "Repair",
    stat: "97.9 % inverter efficiency",
    text: "Some inverters skip readings, which made the whole plant look weaker than it was, so output is scaled by the share of inverters reporting. DC power was logged at ten times its real scale; fixed, the inverters show a believable 97.9 % efficiency.",
    figure: "00_inverter_completeness",
    alt: "Plant output before and after correcting for missing inverter readings",
  },
  {
    title: "Explore",
    stat: "14 analysis steps",
    text: "Distributions, outliers by hour, a day-by-time heatmap, the temperature effect, inverter health and cloudy days. Each finding shaped a feature or a cleaning rule.",
    figure: "05_power_heatmap",
    alt: "Heatmap of plant output by day and time of day",
  },
  {
    title: "Engineer features",
    stat: "11 features, 9 on the ESP32",
    text: "Irradiance and temperatures, irradiance corrected for panel heat, time of day as a sine and cosine, the previous reading, the ramp, and the one-hour mean and spread of irradiance.",
    figure: "16_feature_importance",
    alt: "Permutation importance of each feature",
  },
  {
    title: "Validate honestly",
    stat: "5 day-grouped folds",
    text: "Cross-validation folds are whole days, so the model is never tested on a day it partly trained on. The last week, 11 to 17 June, stays locked away until the end.",
    figure: "14_learning_curve",
    alt: "Learning curve of training and validation error",
  },
  {
    title: "Tune with a guard",
    stat: "Gap 0.0013 R²",
    text: "Five model families, 40 settings each. Any setting that scores more than 0.003 R² better on training data than on validation is rejected as overfitting. A support vector regressor wins.",
    figure: "13_model_comparison",
    alt: "Training and validation scores of the tuned models",
  },
  {
    title: "Add uncertainty",
    stat: "86.7 % inside the 80 % band",
    text: "Conformal prediction puts a calibrated 80 % band around every prediction. On the held-out week 86.7 % of real values fall inside it; raw quantile models managed 60.9 %.",
    figure: "17_holdout_timeseries",
    alt: "Held-out week: actual output, prediction and its band",
  },
  {
    title: "Decide and ship",
    stat: "38 kB on the board",
    text: "Predictions become solar, hybrid or grid decisions. The model is exported to a C header for the ESP32 and matches scikit-learn to within 0.02 kW over 400 test rows.",
    figure: "19_energy_decisions",
    alt: "Decisions from predicted output compared with decisions from real output",
  },
];
