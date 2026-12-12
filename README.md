# AREOS: AI-based Renewable Energy Optimization System

AREOS predicts solar power output from a small set of weather sensors (irradiance, temperature,
clock) and turns each prediction into an energy-use decision: run on solar, mix solar with the
grid, or use the grid only. The model is trained on real plant data and is designed to run on an
ESP32 with an LDR, a DHT11 and voltage/current sensors on the solar panel.

**Result on a held-out week the model never saw:** R² **0.995**, accuracy (1 − WAPE) **97.0 %**.
Training R² is 0.990, so the model does as well on new days as on the days it learned from: there is no overfitting.

![Held-out week: actual vs. predicted, with 80 % interval](reports/figures/17_holdout_timeseries.png)

**Project website:** the [`website/`](website) folder is a Next.js site that walks through one real
day at the plant while showing the model's predictions, the circuit in 3D, the build, the results
and the presentation. To put it online, import this repository on Vercel and set the Root Directory
to `website` (details in [website/README.md](website/README.md)).

## Contents
1. [Results](#results)
2. [Overfitting: what was checked and fixed](#overfitting-what-was-checked-and-fixed)
3. [Repository structure](#repository-structure)
4. [Quick start](#quick-start)
5. [Method](#method)
6. [IoT version: ESP32 hardware and connections](#iot-version-esp32-hardware-and-connections)
7. [Limitations and next steps](#limitations-and-next-steps)
8. [Project website](website/README.md)

## Results

All numbers are on the **held-out week (11 to 17 June 2020)**. It was kept aside until the end and
was not used for training, tuning or model selection.

| Model | Train R² | Held-out R² | Accuracy (1 − WAPE) | MAE | nRMSE |
|---|---|---|---|---|---|
| **AREOS final: SVR (RBF), tuned with overfitting guard** | 0.990 | **0.995** | **97.0 %** | **326 kW** | **1.9 %** |
| AREOS IoT (irradiance + air temperature + clock only) | 0.990 | 0.995 | 96.7 % | 360 kW | 2.0 % |
| Previous version (unconstrained tree ensemble) | 0.998 | 0.994 | 96.6 % | 370 kW | 2.0 % |
| AREOS v1 (original prototype: GBR on 4 features) | 0.998 | 0.992 | 96.2 % | 416 kW | 2.3 % |
| Physics baseline (linear on irradiance only) | 0.985 | 0.983 | 93.0 % | 768 kW | 3.4 % |

* Day-grouped 5-fold cross-validation: train R² 0.9905, validation R² 0.9892, **gap 0.0013**.
* 80 % prediction band (conformal): **86.7 %** of real values inside; the raw quantile models reached only 60.9 %.
* Energy decisions from the prediction match the decisions from the real output **98.4 %** of the time.

**Forecasting ahead** (predict output at *t + h* from readings up to *t*) is harder, because point
sensors cannot see clouds coming:

| Horizon | R² AREOS | R² smart persistence | R² persistence | RMSE reduction vs. smart persistence |
|---|---|---|---|---|
| 15 min | 0.855 | 0.846 | 0.829 | 3 % |
| 30 min | 0.797 | 0.748 | 0.682 | 10 % |
| 60 min | 0.758 | 0.697 | 0.466 | 11 % |
| 120 min | 0.704 | 0.523 | −0.235 | 21 % |

**What the metrics mean.** R² is the share of the variance in output that the model explains.
Accuracy (1 − WAPE) is 1 − total absolute error ÷ total actual output, the energy-weighted share
predicted correctly. MAE is the mean error in kW; nRMSE is RMSE as a share of plant capacity. All scores
use **daylight only** (night output is zero and would inflate every score).

## Overfitting: what was checked and fixed

**Is a score above 0.94 a sign of overfitting?** Not by itself. Overfitting means the model scores much
better on the data it trained on than on new data. Here a **straight line on irradiance alone** scores
R² 0.983 on unseen days, because solar output is almost proportional to sunlight. A high score is a
property of this task: estimating output from the plant's own irradiance sensor at the same moment.

**What was overfitting, and the fix:**

| Check | Before | After |
|---|---|---|
| Train vs. validation R² (day-grouped CV) | 0.998 vs. 0.989 (gap 0.0085) | 0.9905 vs. 0.9892 (gap **0.0013**) |
| Train vs. held-out week R² | 0.998 vs. 0.994 | 0.990 vs. **0.995** |
| Model size | 9 MB (tree ensemble) | 80 kB (SVR) |

1. **Overfitting guard in tuning.** Every setting tried by `RandomizedSearchCV` (40 per model family,
   5 families) is scored on training and validation folds. Settings whose training R² is more than
   **0.003** above validation R² are rejected. Among the rest, the lowest validation error wins.
2. **Regularised search ranges.** Shallower trees, larger leaves, and an irradiance-monotonic constraint
   on gradient boosting (output must rise with sunlight).
3. **Validation that cannot leak.** Cross-validation keeps whole days together, and the last 7 days are
   tested only once at the end. A random 15-minute split put near-identical neighbouring readings in both
   train and test, which made a k-NN model look 7 % better than it is.
4. **Learning curve.** Training and validation error converge as data grows (430 vs. 468 kW at full size).

![Model comparison with overfitting gap](reports/figures/13_model_comparison.png)

| | |
|---|---|
| ![Learning curve](reports/figures/14_learning_curve.png) | ![Actual vs predicted](reports/figures/15_actual_vs_predicted.png) |

**Why the score was not pushed down to 0.94.** Lowering a well-validated score would only make the
model worse; it would not make the result more honest. Where the task really is harder, the scores are
lower on their own: 0.70 to 0.86 for the forecasts above.

## Repository structure

```
AREOS-Solar-Power-Forecasting/
├── notebooks/
│   └── AREOS_Solar_Power_Forecasting.ipynb   full analysis, executed with all outputs
├── areos_pipeline.py      the same analysis as a script (trains, evaluates, exports everything)
├── areos_features.py      feature engineering + decision rule, shared by training and predict.py
├── predict.py             predictions and decisions for new sensor readings (CSV in, CSV out)
├── models/
│   ├── areos_nowcast.joblib   final SVR (full sensor set)
│   └── areos_iot.joblib       IoT SVR (irradiance + air temperature + clock)
├── esp32/areos_esp32/
│   ├── areos_esp32.ino        ESP32 firmware: sensors, on-board model, decisions, relay, LEDs, Wi-Fi
│   └── areos_model.h          IoT model exported as C (generated by areos_pipeline.py)
├── reports/
│   ├── figures/               20 figures (data quality, EDA, modelling, results)
│   ├── metrics.json           all scores from the last run
│   ├── model_comparison.csv
│   └── tuning_results.csv
├── data/README.md         how to get the dataset
├── website/               project site (Next.js, Three.js, Babylon.js, GSAP, daisyUI)
├── requirements.txt
└── LICENSE
```

The notebook and `areos_pipeline.py` contain the same code. The script is written in "percent" cell
format (`# %%`), so `jupytext --to notebook areos_pipeline.py` rebuilds the notebook from it.

## Quick start

```bash
git clone https://github.com/VENOMDANGER2004/AREOS-Solar-Power-Forecasting.git
cd AREOS-Solar-Power-Forecasting
pip install -r requirements.txt
```

1. **Get the data.** Download [Solar Power Generation Data](https://www.kaggle.com/datasets/anikannal/solar-power-generation-data)
   from Kaggle into `data/raw/` (details in [data/README.md](data/README.md)):
   ```bash
   kaggle datasets download -d anikannal/solar-power-generation-data -p data/raw --unzip
   ```
2. **Run the analysis** as a notebook or a script (about 4 minutes on a laptop):
   ```bash
   jupyter notebook notebooks/AREOS_Solar_Power_Forecasting.ipynb
   # or
   python areos_pipeline.py
   ```
   This writes the figures, `reports/metrics.json`, the models and `esp32/areos_esp32/areos_model.h`.
3. **Predict from sensor readings** (works with the ESP32's CSV log too):
   ```bash
   python predict.py --input data/raw/Plant_1_Weather_Sensor_Data.csv --date 2020-06-15
   python predict.py --input esp32_log.csv --home-pv-kw 5 --load-kw 2 --out decisions.csv
   ```

**On Kaggle or Colab:** add the dataset, `!git clone` this repository and open the notebook from the
cloned folder. The pipeline finds `/kaggle/input/solar-power-generation-data` on its own.

## Method

### Data
Kaggle *Solar Power Generation Data*: two plants in India, 34 days (15 May to 17 June 2020), 15-minute
readings. Plant 1 has 22 inverters (68,778 generation rows) and one weather sensor (3,182 rows).

### Data processing
1. Parse the two date formats explicitly (`15-05-2020 00:00` vs. `2020-05-15 00:00:00`).
2. **Completeness correction:** at 101 timestamps some inverters did not report (as few as 4 of 22). Plant
   output = 22 × mean of the inverters that reported. This recovers 4.9 MWh that a plain sum hides.
3. **Unit check:** Plant 1 DC power is recorded at 10× scale. After dividing by 10, inverter efficiency
   is 97.9 %. DC is never used as an input, because it is the plant's own output.
4. Merge onto a regular 15-minute grid; fill weather gaps of up to 1 hour; never fill plant output.
5. Keep daylight rows by the irradiance sensor (`IRRADIATION > 0`), not by `AC_POWER > 0`, which would
   select rows by the answer.

### Exploratory data analysis
| Step | What it shows |
|---|---|
| Data overview | Types, ranges; identifiers and cumulative counters are excluded |
| Missing-data map | 81 slots missing in both files, 25 generation-only, 1 weather-only |
| Distributions | Daylight output and irradiance spread evenly from dawn to noon; panels run about 12 °C above air |
| Outliers | Flat IQR flags nothing; per-hour IQR finds a few midday drops and late-afternoon peaks that match the irradiance (real weather, kept) |
| Whole period, day × time heatmap | Clear days vs. cloudy days |
| Daily profile | Output peaks at 11:45 and runs from about 06:00 to 18:30 |
| Sensor relations | Power vs. irradiance r = 0.992; panel temperature vs. irradiance r = 0.93 |
| Temperature effect | −0.49 % output per °C of panel temperature (crystalline silicon: −0.35 to −0.50) |
| Correlations | Pearson and Spearman agree; time of day alone is uncorrelated with output |
| Inverter efficiency | 96.8 % below 10 % load, 97.9 % above 25 % |
| Inverter health | INV-12 and INV-01 produce 7–8 % less than the fleet median on most days |
| Clouds | Daily energy follows the clear-sky index (r = 0.85), not how jumpy the day is (r = 0.11) |

| | |
|---|---|
| ![Missing data](reports/figures/01_missing_data_map.png) | ![Day x time heatmap](reports/figures/05_power_heatmap.png) |
| ![Sensor relations](reports/figures/07_sensor_relations.png) | ![Inverter health](reports/figures/11_inverter_health.png) |

### Features
All features use only current and past readings, so they work live on the ESP32.

| Feature | Meaning |
|---|---|
| `IRRADIATION`, `AMBIENT_TEMPERATURE`, `MODULE_TEMPERATURE` | Sensor readings |
| `irr_temp_corrected` | Irradiance × (1 − 0.0045 × (T_module − 25)): output after temperature derating |
| `irr_temp_corrected_est` | Same, with T_module estimated from air temperature (NOCT model), for the IoT model |
| `module_minus_ambient` | Panel heating above air temperature |
| `tod_sin`, `tod_cos` | Time of day, cyclical |
| `irr_lag1`, `irr_ramp` | Irradiance 15 min earlier and its change (cloud edges) |
| `irr_mean_1h`, `irr_std_1h` | Mean and variability over the last hour (cloudiness) |

### Models, tuning and selection
* Nine candidates compared with day-grouped CV (training and validation scores side by side).
* Five families tuned with the overfitting guard: SVR, Extra Trees, Ridge, Gradient Boosting and
  monotonic Hist Gradient Boosting. **SVR won** (validation MAE 468 kW, gap 0.0013; C ≈ 91,000,
  ε ≈ 86, γ ≈ 0.0075).
* Prediction intervals: quantile gradient boosting, widened by conformalized quantile regression.
* Forecasting: for each horizon, CV chooses between direct gradient boosting and a smart-persistence
  correction (ridge on the error of "the sky stays as clear as now").

### Energy decisions
Predicted output, as a share of capacity, is scaled to a home system (default 3 kW rooftop PV, 1.2 kW load):

| Decision | Rule | Action |
|---|---|---|
| SOLAR PRIORITY | PV ≥ load | Run on solar, charge the battery with the surplus |
| HYBRID | 25 % of load ≤ PV < load | Solar plus grid |
| GRID ONLY | PV < 25 % of load | Grid only, save the battery |

![Energy decisions](reports/figures/19_energy_decisions.png)

## IoT version: ESP32 hardware and connections

The firmware in `esp32/areos_esp32/` turns AREOS into a stand-alone IoT node. Every 2 seconds it reads
the sensors. Every 15 minutes it averages them, computes the same features as `areos_features.py`, and
runs the IoT SVR **on the ESP32** (from `areos_model.h`) to get the panel's expected output. From that it:
* sets the **decision** (relay + LEDs),
* compares measured with expected power (**performance ratio**) and raises **CHECK PANEL** after two
  slots below 70 %, which catches dust, shading or loose wiring,
* prints one **CSV row** per slot over USB serial (115200 baud) and, if enabled, POSTs it as **JSON** over Wi-Fi.

### Components

| Part | Example | Purpose |
|---|---|---|
| ESP32 dev board | ESP32-WROOM-32 DevKit V1 | Controller, Wi-Fi, clock (NTP) |
| Solar panel | 10–20 W, 12 V class (Voc ≤ 22 V, Isc ≤ 1.5 A) | Energy source being monitored |
| LDR + 330 Ω resistor | GL5528 | Sunlight → irradiance |
| DHT11 module | 3-pin module with pull-up | Air temperature |
| Voltage divider | 100 kΩ + 10 kΩ (1 %) | Panel voltage, 0–36 V |
| Current sensor | ACS712-5A + 10 kΩ / 20 kΩ divider, **or** INA219 | Panel current |
| 1-channel relay module | 5 V, optocoupled, 3.3 V-triggerable | Switches the load between solar and grid supply |
| LEDs + 220 Ω resistors | green, yellow, red | Decision indicators |
| Charge controller, battery, DC load | PWM/MPPT controller, 12 V battery, 12 V fan or lamp | Demo load |

### Wiring

```
                        3.3 V ── 330 Ω ──┬── GPIO34          (LDR: light sensor)
                                         └── LDR ── GND

 DHT11 module:   VCC ── 3.3 V     DATA ── GPIO4     GND ── GND

 Panel + ──┬── 100 kΩ ──┬── GPIO35                  (panel voltage, ÷11)
           │            └── 10 kΩ ── GND
           │
           └── ACS712 IP+ ── ACS712 IP− ── charge controller PV+   (current sensor in the + line)
               ACS712:  VCC ── 5 V (VIN)   GND ── GND
                        OUT ── 10 kΩ ──┬── GPIO32   (scales 0-5 V output to <= 3.3 V)
                                       └── 20 kΩ ── GND
 Panel − ── charge controller PV− ── GND (common ground with the ESP32)

 Relay module:   VCC ── 5 V (VIN)   GND ── GND   IN ── GPIO26
                 COM ── load +      NO ── battery/solar supply +      NC ── grid adapter +

 LEDs (each through 220 Ω to GND):  green ── GPIO25   yellow ── GPIO27   red ── GPIO13

 Optional INA219 instead of ACS712 + divider (set USE_INA219 1):
                 VCC ── 3.3 V   GND ── GND   SDA ── GPIO21   SCL ── GPIO22
                 VIN+ ── panel +      VIN− ── charge controller PV+
```

| ESP32 pin | Connects to | Notes |
|---|---|---|
| GPIO34 | LDR / 330 Ω junction | ADC1, input only |
| GPIO35 | Voltage divider midpoint | ADC1, input only; 3.3 V at the pin = 36 V at the panel |
| GPIO32 | ACS712 OUT through 10 kΩ / 20 kΩ | ADC1 |
| GPIO4 | DHT11 DATA | Add 10 kΩ to 3.3 V if you use a bare sensor, not a module |
| GPIO26 | Relay IN | Active LOW by default (`RELAY_ACTIVE_LOW`) |
| GPIO25 / 27 / 13 | Green / yellow / red LED | 220 Ω series resistors |
| GPIO21 / 22 | INA219 SDA / SCL | Only with `USE_INA219 1` |
| 3.3 V | LDR divider, DHT11, INA219 | |
| VIN (5 V) | ACS712, relay module | Board powered over USB or a 5 V supply |
| GND | Everything, including panel − | One common ground |

**Rules that protect the board**
* ESP32 pins take **at most 3.3 V**. That is why the panel voltage goes through the ÷11 divider and the
  ACS712 output through the 2/3 divider.
* Use **ADC1 pins only** (GPIO32–39). ADC2 pins stop working while Wi-Fi is on.
* Panels above 36 V open-circuit voltage need a bigger divider (raise the 100 kΩ, update `V_DIVIDER`).
* Keep the demo on **low-voltage DC**. If the relay's NC side switches a mains adapter, the mains wiring
  must stay inside a closed, fused enclosure.

### Firmware setup
1. Arduino IDE → Boards Manager: install **esp32** by Espressif; select **ESP32 Dev Module**.
2. Library Manager: **DHT sensor library** (Adafruit) and **Adafruit Unified Sensor**; add **Adafruit INA219** if used.
3. Open `esp32/areos_esp32/areos_esp32.ino`; set `WIFI_SSID`, `WIFI_PASSWORD`, `PANEL_RATED_W`, `LOAD_W`.
4. Boot once with the panel **disconnected or covered**, so the ACS712 zero point is measured.
5. Open Serial Monitor at **115200 baud**. You get `# live:` lines every 10 s and a CSV row every 15 minutes:
   ```
   DATE_TIME,IRRADIATION,AMBIENT_TEMPERATURE,PANEL_V,PANEL_A,PANEL_W,EXPECTED_W,PER_UNIT,PR,DECISION,PANEL_CHECK
   2026-06-15 09:00:00,0.647,29.45,17.50,0.589,10.31,12.72,0.636,0.81,SOLAR PRIORITY,0
   ```
6. Optional: set `ENABLE_HTTP 1` and `SERVER_URL` to send each row as JSON to your server or dashboard.

The firmware was compiled and run against a simulated sunny day with a noon cloud and a dirty-panel
period. It switched to HYBRID under the cloud and raised CHECK PANEL during the fault. It has not yet
been run on a physical board.

### Calibration
The model expects irradiance in **kW/m²**, like the plant's pyranometer. An LDR only gives a rough,
light-dependent resistance, so calibrate before trusting the decisions:
1. **LDR:** on a clear day near noon, compare the `irr` reading with a reference (a pyranometer, a
   calibrated lux meter ÷ 120 klux per kW/m², or a small reference solar cell). Set
   `IRR_CAL_GAIN = reference ÷ reading`. Check again in the morning; if it drifts, adjust `LDR_GAMMA`.
2. **Voltage:** compare `panel V` with a multimeter; adjust `V_DIVIDER` for resistor tolerance.
3. **Current:** the zero is measured at boot; compare `panel A` with a multimeter under load.
4. **Panel size:** on a clean, sunny day the performance ratio `PR` should be near 1. If it sits well
   above or below, set `PANEL_RATED_W` to the panel's real peak output.

For better irradiance, replace the LDR with a small reference cell or a BH1750 light sensor behind a
diffuser. The 0.995 R² above was measured with the plant's pyranometer; with an LDR, accuracy depends on
the calibration and has not been measured on hardware.

### How it fits together

```
 Sensors ─► ESP32 (every 15 min) ─► features ─► SVR in areos_model.h ─► expected W
                                                                    ├─► decision ─► relay + LEDs
                                                                    ├─► PR check ─► CHECK PANEL
                                                                    └─► CSV (serial) / JSON (Wi-Fi)
 CSV log ─► predict.py (plant-scale view) or new training data for areos_pipeline.py
```

## Limitations and next steps
* 34 days from one season (May to June) at one plant; the test week is 7 days.
* Household and panel scaling assume a small system follows the plant's irradiance-to-output curve.
* Low-cost sensors (LDR, DHT11) need calibration; the ESP32 node has been tested in simulation only.
* Next: cross-site test on Plant 2, cloud data for longer forecasts, retraining on the ESP32's own logs.

## Requirements
Python 3.10 or newer. Tested with Python 3.13, numpy 2.5, pandas 3.0, scikit-learn 1.9, scipy 1.18,
matplotlib 3.11 and seaborn 0.13. The saved models were built with scikit-learn 1.9.1; with another
version, retrain them with `python areos_pipeline.py`. ESP32: arduino-esp32 core 2.x or 3.x.

## Dataset and license
Dataset: [Solar Power Generation Data](https://www.kaggle.com/datasets/anikannal/solar-power-generation-data)
by Ani Kannal on Kaggle; not included in this repository. Code: MIT License (see [LICENSE](LICENSE)).
