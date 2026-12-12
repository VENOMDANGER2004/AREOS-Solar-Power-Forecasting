# %% [markdown]
# # AREOS: AI-based Renewable Energy Optimization System
#
# **Solar power prediction and energy-use decisions from weather-sensor data**
#
# AREOS predicts how much power a solar plant produces from the readings of a small weather-sensor
# set (irradiance, temperature, clock). It then turns the prediction into an energy-use decision:
# run on solar, combine solar with the grid, or use the grid only.
#
# **Dataset.** Kaggle, *Solar Power Generation Data* (anikannal). Two solar plants in India, 34 days
# (15 May to 17 June 2020), one reading every 15 minutes: inverter-level power from 22 inverters and
# plant-level weather sensors. This notebook models **Plant 1**.
#
# **What this notebook does differently from a typical solution**
#
# 1. **Correct target.** Inverter rows are missing at some timestamps (as few as 4 of 22 report), so
#    summing AC power makes the plant look like it dropped output. AREOS rebuilds plant power from the
#    inverters that did report.
# 2. **No selection on the target.** Daylight is defined by the irradiance sensor, not by `AC_POWER > 0`.
# 3. **Leak-free evaluation.** Cross-validation keeps whole days together (no 15-minute neighbour in
#    both train and test), and the last 7 days are held out until the very end.
# 4. **Physics-informed features.** Temperature-corrected irradiance, panel heating, cloud variability.
# 5. **Sensor-parity model.** A second model uses only what the AREOS hardware measures
#    (LDR irradiance + DHT11 temperature), with panel temperature estimated by the NOCT model.
# 6. **Uncertainty and decisions.** 80 % prediction intervals, and a check of how often the energy
#    decision from the prediction matches the decision from the real output.
# 7. **Honest forecasting.** Predictions 15 to 120 minutes ahead, compared with persistence baselines.
#
# **Contents**
# 1. Setup · 2. Data loading · 3. Data processing · 4. Exploratory data analysis ·
# 5. Feature extraction · 6. Validation design · 7. Model comparison · 8. Fine-tuning ·
# 9. Held-out evaluation · 10. Prediction intervals · 11. Short-term forecasting ·
# 12. Energy optimization · 13. Saving the models · 14. Conclusions

# %% [markdown]
# ## 1. Setup

# %%
import json
import os
import sys
import time
import warnings
from pathlib import Path

import numpy as np
import pandas as pd
import matplotlib

IN_NOTEBOOK = "ipykernel" in sys.modules or os.environ.get("AREOS_NOTEBOOK") == "1"
if not IN_NOTEBOOK:
    matplotlib.use("Agg")  # running as a script: save figures, don't open windows
import matplotlib.pyplot as plt
import seaborn as sns
import joblib

from sklearn.base import clone
from sklearn.ensemble import (ExtraTreesRegressor, GradientBoostingRegressor,
                              HistGradientBoostingRegressor, RandomForestRegressor, VotingRegressor)
from sklearn.inspection import permutation_importance
from sklearn.linear_model import LinearRegression, Ridge
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import (GroupKFold, KFold, RandomizedSearchCV, cross_val_predict, cross_validate,
                                     learning_curve)
from scipy.stats import loguniform, randint, uniform
from sklearn.neighbors import KNeighborsRegressor
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.svm import SVR

warnings.filterwarnings("ignore", category=FutureWarning)


def find_root():
    """Repository root: the folder that holds areos_features.py."""
    start = Path(__file__).resolve().parent if "__file__" in globals() else Path.cwd()
    for p in [start, *start.parents]:
        if (p / "areos_features.py").exists():
            return p
    return start


ROOT = find_root()
sys.path.insert(0, str(ROOT))
from areos_features import (DECISIONS, FEATURE_DESCRIPTIONS, FEATURE_SETS, STEPS_PER_HOUR,  # noqa: E402
                            add_features, clear_sky_profile, energy_decision, slot_of)

FIG_DIR = ROOT / "reports" / "figures"
MODEL_DIR = ROOT / "models"
REPORT_DIR = ROOT / "reports"
for d in (FIG_DIR, MODEL_DIR, REPORT_DIR):
    d.mkdir(parents=True, exist_ok=True)

SEED = 42
N_INVERTERS = 22
HOLDOUT_DAYS = 7
N_JOBS = int(os.environ.get("AREOS_JOBS", "-1"))
np.random.seed(SEED)

try:
    display  # provided by Jupyter
except NameError:
    def display(obj):
        print(obj.to_string() if hasattr(obj, "to_string") else obj, "\n")

sns.set_theme(style="whitegrid", context="notebook")
plt.rcParams.update({"figure.dpi": 110, "axes.titleweight": "bold", "axes.titlesize": 12})
C_POWER, C_IRR, C_PRED, C_ACCENT = "#1f4e79", "#e69f00", "#c0392b", "#2e8b57"


def show(fig, name):
    """Save the figure under reports/figures and show it in the notebook."""
    fig.savefig(FIG_DIR / f"{name}.png", dpi=150, bbox_inches="tight")
    if IN_NOTEBOOK:
        plt.show()
    else:
        plt.close(fig)


def find_data_dir():
    candidates = [
        os.environ.get("AREOS_DATA"),
        sys.argv[1] if (not IN_NOTEBOOK and len(sys.argv) > 1) else None,
        ROOT / "data" / "raw",
        ROOT / "data",
        Path("/kaggle/input/solar-power-generation-data"),
    ]
    for c in candidates:
        if c and (Path(c) / "Plant_1_Generation_Data.csv").exists():
            return Path(c)
    raise FileNotFoundError(
        "Dataset not found. Download it from https://www.kaggle.com/datasets/anikannal/"
        "solar-power-generation-data and put the CSV files in data/raw/ (see data/README.md)."
    )


DATA_DIR = find_data_dir()
T0 = time.time()
print(f"Data folder: {DATA_DIR}")
print(f"pandas {pd.__version__} | scikit-learn {__import__('sklearn').__version__} | numpy {np.__version__}")

# %% [markdown]
# ## 2. Data loading
#
# Two files for Plant 1:
# * **Generation data**: one row per inverter per 15 minutes: `DC_POWER`, `AC_POWER` (kW), daily and total yield.
# * **Weather sensor data**: one row per 15 minutes for the whole plant: ambient temperature,
#   module (panel) temperature and irradiation (kW/m²).

# %%
gen_raw = pd.read_csv(DATA_DIR / "Plant_1_Generation_Data.csv")
wx_raw = pd.read_csv(DATA_DIR / "Plant_1_Weather_Sensor_Data.csv")

print("Generation:", gen_raw.shape, "| Weather:", wx_raw.shape)
display(gen_raw.head())
display(wx_raw.head())

overview = pd.DataFrame({
    "rows": [len(gen_raw), len(wx_raw)],
    "missing values": [int(gen_raw.isna().sum().sum()), int(wx_raw.isna().sum().sum())],
    "duplicate rows": [int(gen_raw.duplicated().sum()), int(wx_raw.duplicated().sum())],
    "inverters / sensors": [gen_raw["SOURCE_KEY"].nunique(), wx_raw["SOURCE_KEY"].nunique()],
}, index=["Generation", "Weather"])
display(overview)

# %% [markdown]
# ## 3. Data processing
#
# ### 3.1 Timestamps
# The two files use different date formats (`15-05-2020 00:00` and `2020-05-15 00:00:00`).
# Parsing them with an explicit format avoids day/month mix-ups (for example 05-06 read as 6 May).

# %%
gen = gen_raw.copy()
wx = wx_raw.copy()
gen["DATE_TIME"] = pd.to_datetime(gen["DATE_TIME"], format="%d-%m-%Y %H:%M")
wx["DATE_TIME"] = pd.to_datetime(wx["DATE_TIME"], format="%Y-%m-%d %H:%M:%S")

grid = pd.date_range(gen["DATE_TIME"].min().normalize(),
                     gen["DATE_TIME"].max().normalize() + pd.Timedelta("23:45:00"), freq="15min")
off_grid = int((gen["DATE_TIME"].dt.minute % 15 != 0).sum() + (wx["DATE_TIME"].dt.minute % 15 != 0).sum())
print(f"Period: {grid[0]} to {grid[-1]} ({grid.normalize().nunique()} days, {len(grid)} 15-min slots)")
print(f"Timestamps off the 15-min grid: {off_grid}")
print(f"Slots with weather readings:    {wx['DATE_TIME'].nunique()} (missing {len(grid) - wx['DATE_TIME'].nunique()})")
print(f"Slots with generation readings: {gen['DATE_TIME'].nunique()} (missing {len(grid) - gen['DATE_TIME'].nunique()})")

# %% [markdown]
# ### 3.2 Inverter completeness: fixing the target
# Plant output is the sum over 22 inverters, but at some timestamps only part of the fleet reported.
# A plain sum then shows a false drop in output. AREOS uses
#
# $$P_\text{plant}(t) = 22 \times \overline{P}_\text{inverter}(t)$$
#
# where the mean is over the inverters that did report at time *t*.

# %%
inv = gen.groupby("DATE_TIME").agg(
    AC_SUM=("AC_POWER", "sum"), AC_MEAN=("AC_POWER", "mean"),
    DC_MEAN=("DC_POWER", "mean"), N_REPORTING=("SOURCE_KEY", "nunique"))
inv["AC_POWER"] = inv["AC_MEAN"] * N_INVERTERS          # completeness-corrected plant AC power (kW)

coverage = inv["N_REPORTING"].value_counts().sort_index(ascending=False).rename("timestamps")
display(coverage.to_frame().T)
partial = inv[inv["N_REPORTING"] < N_INVERTERS]
print(f"Timestamps with missing inverters: {len(partial)} of {len(inv)}")
print(f"Daylight energy hidden by the plain sum: "
      f"{(partial['AC_POWER'] - partial['AC_SUM']).sum() / 4 / 1000:.1f} MWh")

hidden_by_day = (partial["AC_POWER"] - partial["AC_SUM"]).groupby(partial.index.normalize()).sum()
worst_day = hidden_by_day.idxmax()
d = inv.loc[str(worst_day.date())]
fig, ax = plt.subplots(figsize=(10, 3.6))
ax.plot(d.index, d["AC_SUM"] / 1000, color="grey", lw=1.5, label="Plain sum of reporting inverters")
ax.plot(d.index, d["AC_POWER"] / 1000, color=C_POWER, lw=2, label="Completeness-corrected (AREOS)")
ax2 = ax.twinx()
ax2.step(d.index, d["N_REPORTING"], color=C_PRED, alpha=0.5, where="mid", label="Inverters reporting")
ax2.set_ylim(0, 24); ax2.set_ylabel("Inverters reporting", color=C_PRED); ax2.grid(False)
ax.set_ylabel("Plant AC power (MW)")
ax.set_title(f"Missing inverter rows distort the plain sum ({worst_day:%d %b %Y})")
ax.legend(loc="upper left", fontsize=9)
show(fig, "00_inverter_completeness")

# %% [markdown]
# ### 3.3 DC power unit check
# In Plant 1, DC power is about 10 times AC power, which is physically impossible (an inverter cannot
# output more than it takes in). DC is recorded at 10x scale here; divided by 10 it gives a realistic
# inverter efficiency. DC is used only for this check: it is the plant's own output, so using it as an
# input would leak the answer.

# %%
lit = inv[inv["AC_MEAN"] > 50]
ratio = (lit["DC_MEAN"] / lit["AC_MEAN"]).median()
eff = (lit["AC_MEAN"] / (lit["DC_MEAN"] / 10)).median()
print(f"Median DC/AC ratio as recorded: {ratio:.2f}")
print(f"Inverter efficiency after dividing DC by 10: {eff:.1%}")

# %% [markdown]
# ### 3.4 Merge onto a regular 15-minute grid
# Weather gaps up to 1 hour are filled by time interpolation (sensor values change smoothly). Longer
# gaps stay empty. Plant output is **never** filled: we do not train or test on invented targets.

# %%
wx_cols = ["AMBIENT_TEMPERATURE", "MODULE_TEMPERATURE", "IRRADIATION"]
df = pd.DataFrame(index=grid)
df.index.name = "DATE_TIME"
df = df.join(wx.set_index("DATE_TIME")[wx_cols]).join(inv[["AC_POWER", "AC_SUM", "N_REPORTING"]])
gaps_before = int(df["IRRADIATION"].isna().sum())
df[wx_cols] = df[wx_cols].interpolate(method="time", limit=4, limit_area="inside")
print(f"Weather slots missing: {gaps_before} -> {int(df['IRRADIATION'].isna().sum())} after filling gaps of up to 1 h")
print(f"Slots without plant output (left empty): {int(df['AC_POWER'].isna().sum())}")

# %% [markdown]
# ### 3.5 Daylight mask and outlier screen
# Night readings are all zero and would inflate any score, so models use **daylight only**. Daylight is
# defined by the irradiance sensor (`IRRADIATION > 0`). Filtering on `AC_POWER > 0` instead would
# select rows by the answer.
#
# Outliers are screened with a robust linear fit of power on irradiance. Points more than 6 robust
# standard deviations away are flagged and reported, not deleted.

# %%
df["DAYLIGHT"] = df["IRRADIATION"] > 0
day = df[df["DAYLIGHT"] & df["AC_POWER"].notna()].copy()

slope = np.median(day.loc[day["IRRADIATION"] > 0.1, "AC_POWER"] / day.loc[day["IRRADIATION"] > 0.1, "IRRADIATION"])
resid = day["AC_POWER"] - slope * day["IRRADIATION"]
robust_sd = 1.4826 * np.median(np.abs(resid - np.median(resid)))
day["OUTLIER"] = np.abs(resid) > 6 * robust_sd
print(f"Daylight rows: {len(day)} of {df['AC_POWER'].notna().sum()} rows with output")
print(f"Rows with zero output despite irradiance (dawn/dusk): {int((day['AC_POWER'] == 0).sum())}")
print(f"Flagged outliers: {int(day['OUTLIER'].sum())} ({day['OUTLIER'].mean():.1%})")

# %% [markdown]
# ## 4. Exploratory data analysis
# The EDA goes from the raw tables to the questions that shape the model: what is missing, how each
# variable is distributed, where the outliers are, how output changes over the day and across days,
# and which variables move together.
#
# ### 4.1 Data overview

# %%
def overview_table(frame, name):
    out = pd.DataFrame({
        "dtype": frame.dtypes.astype(str),
        "non-null": frame.notna().sum(),
        "unique": frame.nunique(),
        "min": frame.min(numeric_only=False).astype(str).str[:19],
        "max": frame.max(numeric_only=False).astype(str).str[:19],
    })
    out.index.name = name
    return out


display(overview_table(gen_raw.assign(DATE_TIME=gen["DATE_TIME"]), "generation column"))
display(overview_table(wx_raw.assign(DATE_TIME=wx["DATE_TIME"]), "weather column"))
print("PLANT_ID is constant in both files and SOURCE_KEY in the weather file is a single sensor: "
      "both are identifiers, not features.")
print("DAILY_YIELD and TOTAL_YIELD are cumulative counters derived from output, so they are not used as inputs.")

# %% [markdown]
# ### 4.2 Missing data
# Each cell is one 15-minute slot. Most gaps hit both files at the same time (logger outages), and
# a few days lose whole blocks of readings.

# %%
status = pd.DataFrame(index=grid)
status["wx"] = status.index.isin(wx["DATE_TIME"])
status["gen"] = status.index.isin(gen["DATE_TIME"])
code = np.select([status["wx"] & status["gen"], ~status["wx"] & status["gen"], status["wx"] & ~status["gen"]],
                 [0, 1, 2], default=3)
code_grid = pd.DataFrame({"code": code, "day": status.index.normalize(),
                          "slot": status.index.hour * 4 + status.index.minute // 15}).pivot(index="day", columns="slot", values="code")
from matplotlib.colors import ListedColormap
fig, ax = plt.subplots(figsize=(12, 6))
ax.imshow(code_grid.values, aspect="auto", interpolation="nearest",
          cmap=ListedColormap(["#d9e6f2", C_IRR, "#8e44ad", C_PRED]), vmin=0, vmax=3)
ax.set_yticks(range(len(code_grid)), [d.strftime("%d %b") for d in code_grid.index], fontsize=7)
ax.set_xticks(range(0, 96, 8), [f"{h:02d}:00" for h in range(0, 24, 2)])
ax.set_xlabel("Time of day"); ax.grid(False)
for lab, col in zip(["Both present", "Weather missing", "Generation missing", "Both missing"],
                    ["#d9e6f2", C_IRR, "#8e44ad", C_PRED]):
    ax.plot([], [], "s", color=col, ms=10, label=lab)
ax.legend(loc="upper center", bbox_to_anchor=(0.5, -0.11), ncol=4, fontsize=9, frameon=False)
ax.set_title("Missing-data map (one cell = one 15-minute slot)")
show(fig, "01_missing_data_map")
display(pd.Series(code).map({0: "both present", 1: "weather missing", 2: "generation missing", 3: "both missing"})
        .value_counts().rename("slots").to_frame().T)

# %% [markdown]
# ### 4.3 Distributions (daylight)
# Daylight output and irradiance are spread across their whole range (sunrise to noon to sunset),
# with extra mass near zero from the dawn and dusk hours. Panel temperature runs far above air
# temperature, because the sun heats the panels.

# %%
dist_cols = {"AC_POWER": "Plant AC power (kW)", "IRRADIATION": "Irradiation (kW/m²)",
             "AMBIENT_TEMPERATURE": "Ambient temperature (°C)", "MODULE_TEMPERATURE": "Module temperature (°C)"}
fig, axes = plt.subplots(2, 2, figsize=(11, 7))
for ax, (col, label), color in zip(axes.ravel(), dist_cols.items(), [C_POWER, C_IRR, C_ACCENT, C_PRED]):
    sns.histplot(day[col], bins=40, kde=True, color=color, ax=ax)
    ax.axvline(day[col].median(), color="black", ls="--", lw=1, label=f"median {day[col].median():.1f}")
    ax.set_xlabel(label); ax.legend(fontsize=8)
fig.suptitle("Distributions of daylight readings", fontweight="bold")
fig.tight_layout()
show(fig, "02_distributions")
shape = pd.DataFrame({"mean": day[list(dist_cols)].mean(), "median": day[list(dist_cols)].median(),
                      "std": day[list(dist_cols)].std(), "skewness": day[list(dist_cols)].skew(),
                      "kurtosis": day[list(dist_cols)].kurt()})
display(shape.round(2))

# %% [markdown]
# ### 4.4 Outliers
# A flat IQR rule on all daylight data flags nothing, because output already ranges from zero at dawn to
# its peak at noon. The useful check compares each reading with others at the **same hour**. Box plots
# by hour show a few points outside the whiskers: sudden drops around midday and some bright readings in
# the late afternoon. Output and irradiance show them at the same hours, which points to real weather
# (passing clouds, bright cloud edges) rather than sensor faults, so they stay in the data.

# %%
hourly = day.assign(hour=day.index.hour, AC_MW=day["AC_POWER"] / 1000)
fig, axes = plt.subplots(2, 1, figsize=(12, 7), sharex=True)
sns.boxplot(data=hourly, x="hour", y="AC_MW", color="#9ec5e8", fliersize=2, ax=axes[0])
axes[0].set_ylabel("AC power (MW)")
sns.boxplot(data=hourly, x="hour", y="IRRADIATION", color="#f5d58a", fliersize=2, ax=axes[1])
axes[1].set_ylabel("Irradiation (kW/m²)"); axes[1].set_xlabel("Hour of day")
axes[0].set_title("Output and irradiance by hour of day")
fig.tight_layout()
show(fig, "03_outliers_by_hour")


def iqr_outliers(s):
    q1, q3 = s.quantile([0.25, 0.75])
    return int(((s < q1 - 1.5 * (q3 - q1)) | (s > q3 + 1.5 * (q3 - q1))).sum())


by_hour = {c: sum(iqr_outliers(g[c]) for _, g in hourly.groupby("hour")) for c in dist_cols}
flat = {c: iqr_outliers(day[c]) for c in dist_cols}
display(pd.DataFrame({"IQR outliers, all daylight": flat, "IQR outliers, within each hour": by_hour,
                      "rows": len(day)}))
print(f"Robust power-vs-irradiance screen (section 3.5): {int(day['OUTLIER'].sum())} points flagged")

# %% [markdown]
# ### 4.5 The whole period
# Output follows irradiance every day. The temperature panel shows the daily cycle, with panels heating
# well above the air at midday.

# %%
fig, axes = plt.subplots(2, 1, figsize=(13, 6.5), sharex=True)
axes[0].plot(df.index, df["AC_POWER"] / 1000, color=C_POWER, lw=0.8, label="AC power (MW)")
ax0b = axes[0].twinx()
ax0b.plot(df.index, df["IRRADIATION"], color=C_IRR, lw=0.6, alpha=0.8, label="Irradiation")
ax0b.set_ylabel("kW/m²", color=C_IRR); ax0b.grid(False)
axes[0].set_ylabel("MW"); axes[0].set_title("Plant output and irradiance, 15 May to 17 June 2020")
axes[1].plot(df.index, df["MODULE_TEMPERATURE"], color=C_PRED, lw=0.8, label="Module")
axes[1].plot(df.index, df["AMBIENT_TEMPERATURE"], color=C_ACCENT, lw=0.8, label="Ambient")
axes[1].set_ylabel("°C"); axes[1].legend(loc="upper right", fontsize=9)
show(fig, "04_timeseries")

# %% [markdown]
# ### 4.6 Day-by-day heatmap
# Each row is a day, each column a 15-minute slot. Clear days show a smooth bright arc. Cloudy days
# show broken bands, which are the hardest cases to predict.

# %%
heat = df.assign(day=df.index.normalize(), t=df.index.strftime("%H:%M")).pivot_table(
    index="day", columns="t", values="AC_POWER", aggfunc="mean") / 1000
heat = heat.loc[:, "05:30":"19:00"]
fig, ax = plt.subplots(figsize=(12, 7))
sns.heatmap(heat, cmap="viridis", ax=ax, cbar_kws={"label": "AC power (MW)"},
            yticklabels=[d.strftime("%d %b") for d in heat.index], xticklabels=8)
ax.set_xlabel("Time of day"); ax.set_ylabel("")
ax.set_title("Plant output by day and time")
show(fig, "05_power_heatmap")

# %% [markdown]
# ### 4.7 Daily profile
# Median and interquartile range for each 15-minute slot across all 34 days. Power follows irradiance
# closely. The spread around midday comes from cloudy days.

# %%
prof = df.assign(tod=df.index.hour + df.index.minute / 60).groupby("tod")
q = prof[["AC_POWER", "IRRADIATION"]].quantile([0.25, 0.5, 0.75]).unstack()
fig, ax = plt.subplots(figsize=(10, 4))
ax.fill_between(q.index, q[("AC_POWER", 0.25)] / 1000, q[("AC_POWER", 0.75)] / 1000, color=C_POWER, alpha=0.2)
ax.plot(q.index, q[("AC_POWER", 0.5)] / 1000, color=C_POWER, lw=2, label="AC power (median, IQR)")
ax.set_ylabel("Plant AC power (MW)"); ax.set_xlabel("Hour of day"); ax.set_xticks(range(0, 25, 2))
ax2 = ax.twinx()
ax2.plot(q.index, q[("IRRADIATION", 0.5)], color=C_IRR, lw=2, ls="--", label="Irradiation (median)")
ax2.set_ylabel("Irradiation (kW/m²)", color=C_IRR); ax2.grid(False)
ax.set_title("Average day: power follows the sun")
h1, l1 = ax.get_legend_handles_labels(); h2, l2 = ax2.get_legend_handles_labels()
ax.legend(h1 + h2, l1 + l2, loc="upper left", fontsize=9)
show(fig, "06_daily_profile")
peak = q[("AC_POWER", 0.5)].idxmax()
print(f"Median output peaks at {int(peak):02d}:{int(round(peak % 1 * 60)):02d}; "
      f"first output around {q.index[q[('AC_POWER', 0.5)] > 0][0]:.2f} h, last around {q.index[q[('AC_POWER', 0.5)] > 0][-1]:.2f} h")

# %% [markdown]
# ### 4.8 Relations between the sensors
# Left: power against irradiance, the relation the model relies on, with the outliers from section 3.5
# marked. Middle: panel temperature rises with irradiance (the sun heats the panel). Right: panel
# against air temperature.

# %%
fig, axes = plt.subplots(1, 3, figsize=(15, 4.4))
axes[0].scatter(day["IRRADIATION"], day["AC_POWER"] / 1000, s=6, alpha=0.5, color=C_POWER, label="daylight readings")
o = day[day["OUTLIER"]]
axes[0].scatter(o["IRRADIATION"], o["AC_POWER"] / 1000, s=30, facecolors="none", edgecolors=C_PRED, label="flagged outliers")
axes[0].set_xlabel("Irradiation (kW/m²)"); axes[0].set_ylabel("AC power (MW)")
axes[0].set_title(f"Irradiance vs. power (r = {day['IRRADIATION'].corr(day['AC_POWER']):.3f})"); axes[0].legend(fontsize=8)
sc = axes[1].scatter(day["IRRADIATION"], day["MODULE_TEMPERATURE"], c=day["AMBIENT_TEMPERATURE"], cmap="coolwarm", s=6)
axes[1].set_xlabel("Irradiation (kW/m²)"); axes[1].set_ylabel("Module temperature (°C)")
axes[1].set_title(f"Sun heats the panels (r = {day['IRRADIATION'].corr(day['MODULE_TEMPERATURE']):.3f})")
fig.colorbar(sc, ax=axes[1], label="Ambient (°C)")
axes[2].scatter(day["AMBIENT_TEMPERATURE"], day["MODULE_TEMPERATURE"], s=6, alpha=0.5, color=C_ACCENT)
lims = [day["AMBIENT_TEMPERATURE"].min(), day["AMBIENT_TEMPERATURE"].max()]
axes[2].plot(lims, lims, "k--", lw=1, label="module = ambient")
axes[2].set_xlabel("Ambient temperature (°C)"); axes[2].set_ylabel("Module temperature (°C)")
axes[2].set_title("Panels run hotter than the air"); axes[2].legend(fontsize=8)
fig.tight_layout()
show(fig, "07_sensor_relations")

# %% [markdown]
# ### 4.9 Temperature effect
# At the same irradiance, hotter panels produce less. Output per unit irradiance (specific yield),
# measured at strong sun (irradiance above 0.5 kW/m²), falls as panel temperature rises.

# %%
strong = day[day["IRRADIATION"] > 0.5].copy()
strong["SPECIFIC_YIELD"] = strong["AC_POWER"] / strong["IRRADIATION"]
coef = np.polyfit(strong["MODULE_TEMPERATURE"], strong["SPECIFIC_YIELD"], 1)
gamma_obs = coef[0] / np.polyval(coef, 25.0)
fig, ax = plt.subplots(figsize=(7.5, 4.4))
ax.scatter(strong["MODULE_TEMPERATURE"], strong["SPECIFIC_YIELD"] / 1000, s=8, alpha=0.5, color=C_POWER)
xs = np.linspace(strong["MODULE_TEMPERATURE"].min(), strong["MODULE_TEMPERATURE"].max(), 50)
ax.plot(xs, np.polyval(coef, xs) / 1000, color=C_PRED, lw=2, label=f"Fit: {gamma_obs * 100:+.2f} % per °C")
ax.set_xlabel("Module temperature (°C)"); ax.set_ylabel("MW per kW/m²")
ax.set_title("Hotter panels yield less (irradiance > 0.5)"); ax.legend()
show(fig, "08_temperature_effect")
print(f"Observed temperature coefficient: {gamma_obs * 100:+.2f} % per °C "
      f"(typical crystalline silicon: -0.35 to -0.50 % per °C)")

# %% [markdown]
# ### 4.10 Correlations
# Pearson measures straight-line relations; Spearman measures any steady (monotonic) relation.

# %%
corr_frame = day[["AC_POWER", "IRRADIATION", "MODULE_TEMPERATURE", "AMBIENT_TEMPERATURE"]].assign(
    HOUR=day.index.hour + day.index.minute / 60)
fig, axes = plt.subplots(1, 2, figsize=(12, 4.6))
for ax, method in zip(axes, ["pearson", "spearman"]):
    sns.heatmap(corr_frame.corr(method=method), annot=True, fmt=".2f", cmap="RdBu_r", vmin=-1, vmax=1, ax=ax,
                cbar=method == "spearman")
    ax.set_title(f"{method.capitalize()} correlation (daylight)")
fig.tight_layout()
show(fig, "09_correlation")
print(corr_frame.corr()["AC_POWER"].drop("AC_POWER").sort_values(ascending=False).round(3).to_string())

# %% [markdown]
# ### 4.11 Inverter efficiency
# With DC divided by 10 (section 3.3), AC/DC is the inverter efficiency. It is lower at low load
# (mornings and evenings) and flat near its peak above about a quarter of rated load. That is the
# normal efficiency curve of an inverter, and it is one reason output is slightly non-linear in irradiance.

# %%
rows_eff = gen[(gen["DC_POWER"] > 0) & (gen["AC_POWER"] > 0)].copy()
rows_eff["DC_KW"] = rows_eff["DC_POWER"] / 10
rows_eff["EFF"] = rows_eff["AC_POWER"] / rows_eff["DC_KW"]
rows_eff["LOAD"] = rows_eff["DC_KW"] / rows_eff["DC_KW"].quantile(0.999)
bins = pd.cut(rows_eff["LOAD"], np.linspace(0, 1, 21))
eff_curve = rows_eff.groupby(bins, observed=True)["EFF"].median()
fig, ax = plt.subplots(figsize=(8, 4))
smp = rows_eff.sample(5000, random_state=SEED)
ax.scatter(smp["LOAD"], smp["EFF"] * 100, s=3, alpha=0.25, color="#9aa5b1")
ax.plot([iv.mid for iv in eff_curve.index], eff_curve.values * 100, color=C_POWER, lw=2.5, marker="o", label="median")
ax.set_ylim(90, 100); ax.set_xlabel("Inverter load (share of maximum DC input)"); ax.set_ylabel("Efficiency (%)")
ax.set_title("Inverter efficiency rises with load"); ax.legend()
show(fig, "10_inverter_efficiency")
print(f"Median efficiency below 10 % load: {rows_eff.loc[rows_eff['LOAD'] < 0.1, 'EFF'].median():.1%}; "
      f"above 25 % load: {rows_eff.loc[rows_eff['LOAD'] > 0.25, 'EFF'].median():.1%}")

# %% [markdown]
# ### 4.12 Inverter health
# Each inverter's daily energy relative to the fleet median that day. Values well below 100 % point to
# an inverter that is soiled, shaded or faulty, which is the kind of anomaly AREOS should flag.

# %%
gen["DATE"] = gen["DATE_TIME"].dt.normalize()
inv_day = gen.groupby(["SOURCE_KEY", "DATE"])["AC_POWER"].sum().unstack() / 4
health = inv_day / inv_day.median(axis=0) * 100
health.index = [f"INV-{i + 1:02d}" for i in range(len(health))]
fig, ax = plt.subplots(figsize=(12, 6))
sns.heatmap(health, cmap="RdYlGn", vmin=85, vmax=105, ax=ax, cbar_kws={"label": "% of fleet median"},
            xticklabels=[d.strftime("%d %b") for d in health.columns])
ax.set_xlabel(""); ax.set_title("Inverter daily energy vs. fleet median")
show(fig, "11_inverter_health")
weak = pd.DataFrame({"median % of fleet": health.median(axis=1).round(1), "days below 95 %": (health < 95).sum(axis=1)})
display(weak.sort_values("median % of fleet").head(5))

# %% [markdown]
# ### 4.13 Clouds
# Left: fifteen-minute changes in irradiance. Most are small, but a long tail of sudden drops and jumps
# comes from passing clouds. Right: each day's energy against its **clear-sky index**, the share of
# clear-sky irradiance that actually reached the panels. The clear-sky curve is the 95th percentile of
# irradiance at each time of day across the 34 days.

# %%
ramps = df["IRRADIATION"].diff()[df["DAYLIGHT"]].dropna()
cs_eda = clear_sky_profile(df["IRRADIATION"].dropna())
sunlit = cs_eda.values[slot_of(df.index)] > 0.1
kt = (df["IRRADIATION"] / cs_eda.values[slot_of(df.index)]).where(sunlit).clip(0, 1.5)
daily = pd.DataFrame({"ENERGY_MWH": df["AC_POWER"].groupby(df.index.normalize()).sum() / 4 / 1000,
                      "CLEAR_SKY_INDEX": kt.groupby(df.index.normalize()).mean(),
                      "VARIABILITY": kt.diff().abs().groupby(df.index.normalize()).mean()})
r_kt = daily["CLEAR_SKY_INDEX"].corr(daily["ENERGY_MWH"])
r_var = daily["VARIABILITY"].corr(daily["ENERGY_MWH"])
fig, axes = plt.subplots(1, 2, figsize=(12, 4))
axes[0].hist(ramps, bins=80, color=C_IRR, alpha=0.85)
axes[0].set_yscale("log"); axes[0].set_xlabel("Change in irradiation over 15 min (kW/m²)")
axes[0].set_ylabel("Count (log)"); axes[0].set_title("Irradiance ramps: a heavy tail from clouds")
axes[1].scatter(daily["CLEAR_SKY_INDEX"], daily["ENERGY_MWH"], color=C_POWER)
axes[1].set_xlabel("Daily mean clear-sky index"); axes[1].set_ylabel("Daily energy (MWh)")
axes[1].set_title(f"Daily energy follows the clear-sky index (r = {r_kt:.2f})")
fig.tight_layout()
show(fig, "12_clouds")
print(f"Ramps larger than 0.2 kW/m² in 15 min: {(ramps.abs() > 0.2).mean():.1%} of daylight intervals")
print(f"Daily energy vs. clear-sky index: r = {r_kt:.2f}; vs. how jumpy the day is: r = {r_var:.2f}. "
      "Clouds decide the daily total through how much sun they block, not through how often it changes.")

# %% [markdown]
# ### 4.14 What the EDA means for the model
# * **Irradiance is the main driver.** It explains almost all of the variation in output, so even a
#   straight line scores high. Any model must be judged against that baseline, and a score near 1 does
#   not by itself mean overfitting.
# * **Temperature matters a little.** Output falls about 0.5 % per °C of panel temperature, so a
#   temperature-corrected irradiance feature is added.
# * **Clouds are the hard part.** They cause sudden midday dips and ramps that the model must follow
#   from recent readings, so the features include irradiance history and variability.
# * **Time of day helps with the inverter curve and dawn/dusk effects**, so it is encoded as a cycle.
# * **Data issues are handled, not ignored**: missing slots are left empty, the target is corrected for
#   missing inverters, and identifiers and cumulative counters are excluded.

# %% [markdown]
# ## 5. Feature extraction
# All features use only the current and earlier sensor readings, so they can be computed live on the
# AREOS hardware. The code is in `areos_features.py` and is shared with `predict.py`.

# %%
feat = add_features(df[wx_cols])
feat["AC_POWER"] = df["AC_POWER"]
feat["DATE"] = feat.index.normalize()
data = feat[df["DAYLIGHT"] & df["AC_POWER"].notna()].dropna(subset=FEATURE_SETS["full"]).copy()

display(pd.DataFrame({
    "feature": FEATURE_SETS["full"] + ["irr_temp_corrected_est"],
    "description": [FEATURE_DESCRIPTIONS[c] for c in FEATURE_SETS["full"] + ["irr_temp_corrected_est"]],
    "full model": ["yes" if c in FEATURE_SETS["full"] else "" for c in FEATURE_SETS["full"] + ["irr_temp_corrected_est"]],
    "IoT model": ["yes" if c in FEATURE_SETS["iot"] else "" for c in FEATURE_SETS["full"] + ["irr_temp_corrected_est"]],
}).set_index("feature"))
print(f"Modelling rows (daylight, all features available): {len(data)}")
display(data[FEATURE_SETS["full"]].head())

# %% [markdown]
# ## 6. Validation design
# * **Held-out test week**: the last 7 days are kept aside until the final evaluation.
# * **Day-grouped 5-fold cross-validation** on the first 27 days: every fold holds out whole days.
#
# Neighbouring 15-minute readings are nearly identical. A random split puts some in training and their
# neighbours in testing, which flatters the score. The check below runs the same model both ways.

# %%
all_days = sorted(data["DATE"].unique())
test_days = all_days[-HOLDOUT_DAYS:]
train = data[~data["DATE"].isin(test_days)].copy()
test = data[data["DATE"].isin(test_days)].copy()
CV = GroupKFold(n_splits=5)
X_tr, y_tr, g_tr = train[FEATURE_SETS["full"]], train["AC_POWER"], train["DATE"]
X_te, y_te = test[FEATURE_SETS["full"]], test["AC_POWER"]
print(f"Training: {train['DATE'].nunique()} days, {len(train)} rows "
      f"({train.index.min():%d %b} to {train.index.max():%d %b})")
print(f"Held-out: {test['DATE'].nunique()} days, {len(test)} rows "
      f"({test.index.min():%d %b} to {test.index.max():%d %b})")

probe = KNeighborsRegressor(n_neighbors=3)
leaky = cross_validate(make_pipeline(StandardScaler(), probe), X_tr, y_tr,
                       cv=KFold(5, shuffle=True, random_state=SEED), scoring="neg_mean_absolute_error")
honest = cross_validate(make_pipeline(StandardScaler(), probe), X_tr, y_tr, groups=g_tr,
                        cv=CV, scoring="neg_mean_absolute_error")
print(f"\n3-NN MAE, random 15-min split: {-leaky['test_score'].mean():7.1f} kW  (optimistic)")
print(f"3-NN MAE, day-grouped split:   {-honest['test_score'].mean():7.1f} kW  (used from here on)")

# %% [markdown]
# ## 7. Model comparison
# Nine candidates, all scored with the same day-grouped cross-validation. Next to the validation
# score, the table shows the **training** score and the **gap** between them. A large gap means the
# model memorises the training days instead of learning the relation (**overfitting**).
# * **Physics baseline**: linear regression on irradiance alone.
# * **AREOS v1**: the original prototype, a Gradient Boosting Regressor on ambient temperature,
#   irradiation, hour and month.
# * Seven models on the full feature set: Ridge, SVR, k-NN, Random Forest, Extra Trees,
#   Gradient Boosting and Histogram Gradient Boosting, with default-style settings.

# %%
v1_cols = ["AMBIENT_TEMPERATURE", "IRRADIATION", "hour", "month"]
for frame in (train, test):
    frame["hour"] = frame.index.hour
    frame["month"] = frame.index.month

candidates = {
    "Linear (irradiance only)": (["IRRADIATION"], LinearRegression()),
    "AREOS v1 (GBR, 4 features)": (v1_cols, GradientBoostingRegressor(n_estimators=200, max_depth=4, random_state=SEED)),
    "Ridge": (FEATURE_SETS["full"], make_pipeline(StandardScaler(), Ridge(alpha=1.0))),
    "SVR (RBF)": (FEATURE_SETS["full"], make_pipeline(StandardScaler(), SVR(C=3000, epsilon=50))),
    "k-NN": (FEATURE_SETS["full"], make_pipeline(StandardScaler(), KNeighborsRegressor(n_neighbors=10, weights="distance"))),
    "Random Forest": (FEATURE_SETS["full"], RandomForestRegressor(n_estimators=300, min_samples_leaf=2, n_jobs=N_JOBS, random_state=SEED)),
    "Extra Trees": (FEATURE_SETS["full"], ExtraTreesRegressor(n_estimators=300, min_samples_leaf=2, n_jobs=N_JOBS, random_state=SEED)),
    "Gradient Boosting": (FEATURE_SETS["full"], GradientBoostingRegressor(n_estimators=300, max_depth=3, learning_rate=0.05, random_state=SEED)),
    "Hist Gradient Boosting": (FEATURE_SETS["full"], HistGradientBoostingRegressor(max_iter=300, learning_rate=0.05, random_state=SEED)),
}
SCORING = {"r2": "r2", "mae": "neg_mean_absolute_error", "rmse": "neg_root_mean_squared_error"}


def cv_scores(model, cols, frame=None):
    frame = train if frame is None else frame
    s = cross_validate(model, frame[cols], frame["AC_POWER"], groups=frame["DATE"], cv=CV, scoring=SCORING,
                       return_train_score=True)
    return {"train R2": s["train_r2"].mean(), "validation R2": s["test_r2"].mean(),
            "gap (train - val)": s["train_r2"].mean() - s["test_r2"].mean(),
            "validation MAE (kW)": -s["test_mae"].mean(), "validation RMSE (kW)": -s["test_rmse"].mean()}


comparison = pd.DataFrame({name: cv_scores(model, cols) for name, (cols, model) in candidates.items()}).T
comparison = comparison.sort_values("validation MAE (kW)")
display(comparison.round({"train R2": 4, "validation R2": 4, "gap (train - val)": 4,
                          "validation MAE (kW)": 0, "validation RMSE (kW)": 0}))

fig, axes = plt.subplots(1, 2, figsize=(13, 4.4), gridspec_kw={"width_ratios": [1.4, 1]})
order = comparison.index[::-1]
axes[0].barh(order, comparison.loc[order, "validation MAE (kW)"], color=C_POWER)
for i, v in enumerate(comparison.loc[order, "validation MAE (kW)"]):
    axes[0].text(v + 8, i, f"{v:.0f}", va="center", fontsize=9)
axes[0].set_xlabel("Validation MAE (kW), lower is better"); axes[0].set_title("Accuracy on unseen days")
gap = comparison.loc[order, "gap (train - val)"]
axes[1].barh(order, gap, color=[C_PRED if g > 0.003 else C_ACCENT for g in gap])
axes[1].axvline(0.003, color="black", ls="--", lw=1)
axes[1].set_yticklabels([]); axes[1].set_xlabel("Train R² − validation R²")
axes[1].xaxis.set_major_locator(matplotlib.ticker.MaxNLocator(4))
axes[1].set_title("Overfitting gap (red: above 0.003)")
fig.tight_layout()
show(fig, "13_model_comparison")

# %% [markdown]
# **Reading the table.** Every model scores high, and even the straight line on irradiance alone reaches
# a validation R² near 0.98. The relation is close to physics (output ∝ sunlight), so a high score is
# expected here and is not by itself a sign of overfitting. The sign is the **gap**. The tree ensembles
# fit their training days almost perfectly (train R² 0.997–0.999) but lose about 0.01 on new days, and
# k-NN memorises the training set outright (train R² 1.0). Ridge, SVR and the linear models score about
# the same on training and unseen days.
#
# ## 8. Fine-tuning with an overfitting guard
# Five model families are tuned with randomized search (40 settings each), scored by the same
# day-grouped CV. Settings are kept only if they pass an **overfitting guard**: training R² may be at
# most **0.003** above validation R². Among the settings that pass, the one with the lowest validation
# MAE wins. Tree models are searched in shallower, more regularised ranges, and the gradient-boosting
# model is forced to rise with irradiance (a monotonic constraint), as physics requires.

# %%
MAX_GAP = 0.003
N_ITER = int(os.environ.get("AREOS_TUNE_ITER", "40"))
MONO = [1 if c in ("IRRADIATION", "irr_temp_corrected", "irr_lag1", "irr_mean_1h") else 0 for c in FEATURE_SETS["full"]]
search_spaces = {
    "Ridge": (make_pipeline(StandardScaler(), Ridge()), {"ridge__alpha": loguniform(1e-3, 1e3)}),
    "SVR (RBF)": (make_pipeline(StandardScaler(), SVR()), {
        "svr__C": loguniform(1e2, 1e5), "svr__epsilon": loguniform(5, 200), "svr__gamma": loguniform(3e-3, 0.3)}),
    "Extra Trees": (ExtraTreesRegressor(n_estimators=300, n_jobs=N_JOBS, random_state=SEED), {
        "max_depth": randint(3, 11), "min_samples_leaf": randint(5, 40), "max_features": uniform(0.4, 0.6)}),
    "Gradient Boosting": (GradientBoostingRegressor(random_state=SEED), {
        "n_estimators": randint(100, 600), "learning_rate": loguniform(0.02, 0.15), "max_depth": randint(2, 4),
        "min_samples_leaf": randint(10, 80), "subsample": uniform(0.6, 0.35)}),
    "Hist Gradient Boosting (monotonic)": (HistGradientBoostingRegressor(monotonic_cst=MONO, random_state=SEED), {
        "max_iter": randint(100, 600), "learning_rate": loguniform(0.02, 0.15), "max_depth": randint(2, 5),
        "max_leaf_nodes": randint(4, 16), "min_samples_leaf": randint(20, 120), "l2_regularization": loguniform(0.01, 10)}),
}


def pick_with_guard(cv_results):
    """refit= callable: lowest validation MAE among settings whose train-validation R² gap <= MAX_GAP."""
    gap = cv_results["mean_train_r2"] - cv_results["mean_test_r2"]
    ok = np.flatnonzero(gap <= MAX_GAP)
    if ok.size == 0:
        return int(np.argmin(gap))
    return int(ok[np.argmax(cv_results["mean_test_mae"][ok])])


def guarded_search(estimator, space, X, y, groups):
    search = RandomizedSearchCV(estimator, space, n_iter=N_ITER, cv=CV, random_state=SEED,
                                scoring={"mae": "neg_mean_absolute_error", "r2": "r2"}, refit=pick_with_guard,
                                return_train_score=True, n_jobs=1 if isinstance(estimator, ExtraTreesRegressor) else N_JOBS)
    search.fit(X, y, groups=groups)
    return search


tuned, tuning_rows, searches = {}, [], {}
for name, (base, space) in search_spaces.items():
    t_start = time.time()
    search = guarded_search(base, space, X_tr, y_tr, g_tr)
    r, i = search.cv_results_, search.best_index_
    gap_all = r["mean_train_r2"] - r["mean_test_r2"]
    tuned[name], searches[name] = search.best_estimator_, search
    best_params = {k.split("__")[-1]: (round(v, 4) if isinstance(v, float) else v) for k, v in search.best_params_.items()}
    tuning_rows.append({"model": name, "settings passing guard": f"{int((gap_all <= MAX_GAP).sum())}/{len(gap_all)}",
                        "train R2": r["mean_train_r2"][i], "validation R2": r["mean_test_r2"][i],
                        "gap": gap_all[i], "validation MAE (kW)": -r["mean_test_mae"][i],
                        "seconds": time.time() - t_start, "best parameters": best_params})
tuning = pd.DataFrame(tuning_rows).set_index("model").sort_values("validation MAE (kW)")
display(tuning.drop(columns="best parameters").round({"train R2": 4, "validation R2": 4, "gap": 4,
                                                      "validation MAE (kW)": 0, "seconds": 0}))
for name, row in tuning.iterrows():
    print(f"{name}: {row['best parameters']}")

previous = VotingRegressor([
    ("et", ExtraTreesRegressor(n_estimators=200, min_samples_leaf=3, max_features=0.9, max_depth=12, n_jobs=N_JOBS, random_state=SEED)),
    ("rf", RandomForestRegressor(n_estimators=300, min_samples_leaf=2, max_features=0.6, max_depth=12, n_jobs=N_JOBS, random_state=SEED)),
    ("hgb", HistGradientBoostingRegressor(max_iter=700, learning_rate=0.02, max_leaf_nodes=15, min_samples_leaf=10,
                                          l2_regularization=0.1, random_state=SEED))])
prev = cv_scores(previous, FEATURE_SETS["full"])
print(f"\nPrevious version (unconstrained tree ensemble): validation R2 {prev['validation R2']:.4f}, "
      f"gap {prev['gap (train - val)']:.4f}, MAE {prev['validation MAE (kW)']:.0f} kW -> fails the guard")

passing = tuning[tuning["gap"] <= MAX_GAP]
FINAL_NAME = passing.index[0] if len(passing) else tuning["gap"].idxmin()
final_model = clone(tuned[FINAL_NAME])
print(f"Selected model: {FINAL_NAME}")

# %% [markdown]
# ### 8.1 Learning curve of the selected model
# Training and validation scores as the model sees more training days. When the two curves meet and
# flatten, the model has learned what the data can teach and is not memorising it.

# %%
sizes, lc_train, lc_val = learning_curve(clone(final_model), X_tr, y_tr, groups=g_tr, cv=CV,
                                         train_sizes=np.linspace(0.2, 1.0, 6), scoring="neg_mean_absolute_error",
                                         n_jobs=N_JOBS, shuffle=True, random_state=SEED)
fig, ax = plt.subplots(figsize=(8, 4.2))
for scores, label, color in [(-lc_train, "Training", C_POWER), (-lc_val, "Validation (unseen days)", C_PRED)]:
    ax.plot(sizes, scores.mean(axis=1), marker="o", lw=2, color=color, label=label)
    ax.fill_between(sizes, scores.mean(axis=1) - scores.std(axis=1), scores.mean(axis=1) + scores.std(axis=1),
                    color=color, alpha=0.15)
ax.set_xlabel("Training rows (15-min daylight readings)"); ax.set_ylabel("MAE (kW)")
ax.set_title(f"Learning curve: {FINAL_NAME}"); ax.legend()
show(fig, "14_learning_curve")
print(f"At full size: training MAE {-lc_train[-1].mean():.0f} kW, validation MAE {-lc_val[-1].mean():.0f} kW")

# %% [markdown]
# ## 9. Held-out evaluation
# The selected model is refit on all 27 training days and scored **once** on the held-out week.
# The IoT model gets the same guarded tuning, using only the inputs the AREOS board has.
#
# **Metrics**
# * **R²**: share of the variance in plant output explained by the model.
# * **MAE / RMSE**: average and root-mean-square error in kW.
# * **nRMSE**: RMSE as a percentage of plant capacity (the highest training output).
# * **Accuracy**: 1 − WAPE, where WAPE is total absolute error ÷ total actual output.
#   This is the energy-weighted share of output predicted correctly.

# %%
CAPACITY_KW = float(train["AC_POWER"].quantile(0.999))


def metrics(y_true, y_pred):
    y_true, y_pred = np.asarray(y_true), np.asarray(y_pred)
    err = y_pred - y_true
    return {"R2": r2_score(y_true, y_pred),
            "MAE (kW)": mean_absolute_error(y_true, y_pred),
            "RMSE (kW)": float(np.sqrt(mean_squared_error(y_true, y_pred))),
            "nRMSE (%)": float(np.sqrt(np.mean(err ** 2)) / CAPACITY_KW * 100),
            "Accuracy (1-WAPE, %)": float((1 - np.abs(err).sum() / np.abs(y_true).sum()) * 100)}


final_model.fit(X_tr, y_tr)
test["PRED"] = final_model.predict(X_te).clip(min=0)

iot_base, iot_space = search_spaces[FINAL_NAME]
if isinstance(iot_base, HistGradientBoostingRegressor):
    iot_base = clone(iot_base).set_params(monotonic_cst=[1 if c in ("IRRADIATION", "irr_temp_corrected_est", "irr_lag1", "irr_mean_1h") else 0
                                                         for c in FEATURE_SETS["iot"]])
iot_search = guarded_search(clone(iot_base), iot_space, train[FEATURE_SETS["iot"]], y_tr, g_tr)
iot_model = iot_search.best_estimator_
test["PRED_IOT"] = iot_model.predict(test[FEATURE_SETS["iot"]]).clip(min=0)

v1 = GradientBoostingRegressor(n_estimators=200, max_depth=4, random_state=SEED).fit(train[v1_cols], y_tr)
baseline = LinearRegression().fit(train[["IRRADIATION"]], y_tr)
previous.fit(X_tr, y_tr)

holdout = pd.DataFrame({
    f"AREOS final: {FINAL_NAME}": metrics(y_te, test["PRED"]),
    "AREOS IoT (LDR + DHT11 inputs only)": metrics(y_te, test["PRED_IOT"]),
    "Previous version (unconstrained tree ensemble)": metrics(y_te, previous.predict(X_te)),
    "AREOS v1 (GBR, 4 features)": metrics(y_te, v1.predict(test[v1_cols])),
    "Linear (irradiance only)": metrics(y_te, baseline.predict(test[["IRRADIATION"]])),
}).T
holdout.insert(0, "train R2", [r2_score(y_tr, final_model.predict(X_tr)),
                               r2_score(y_tr, iot_model.predict(train[FEATURE_SETS["iot"]])),
                               r2_score(y_tr, previous.predict(X_tr)),
                               r2_score(y_tr, v1.predict(train[v1_cols])),
                               r2_score(y_tr, baseline.predict(train[["IRRADIATION"]]))])
holdout = holdout.rename(columns={"R2": "held-out R2"})
display(holdout.round(4))
fr = holdout.iloc[0]
print(f"Final model: train R2 {fr['train R2']:.4f}, held-out R2 {fr['held-out R2']:.4f} "
      f"(difference {fr['held-out R2'] - fr['train R2']:+.4f}): it does as well on new days as on the days it learned from.")
per_day = test.groupby("DATE").apply(lambda f: pd.Series(metrics(f["AC_POWER"], f["PRED"])))
per_day.index = [d.strftime("%a %d %b") for d in per_day.index]
print("Per day, final model:")
display(per_day.round(3))

# %%
fig, axes = plt.subplots(1, 2, figsize=(12, 4.8))
lim = max(test["AC_POWER"].max(), test["PRED"].max()) / 1000 * 1.05
axes[0].scatter(test["AC_POWER"] / 1000, test["PRED"] / 1000, s=10, alpha=0.6, color=C_POWER)
axes[0].plot([0, lim], [0, lim], "k--", lw=1)
axes[0].set_xlim(0, lim); axes[0].set_ylim(0, lim)
axes[0].set_xlabel("Actual (MW)"); axes[0].set_ylabel("Predicted (MW)")
m = holdout.iloc[0]
axes[0].set_title(f"Held-out week: R² {m['held-out R2']:.3f}, accuracy {m['Accuracy (1-WAPE, %)']:.1f} %")
res = (test["PRED"] - test["AC_POWER"]) / 1000
axes[1].scatter(test["IRRADIATION"], res, s=10, alpha=0.6, color=C_PRED)
axes[1].axhline(0, color="k", lw=1)
axes[1].set_xlabel("Irradiation (kW/m²)"); axes[1].set_ylabel("Prediction error (MW)")
axes[1].set_title("Prediction error vs. irradiance")
fig.tight_layout()
show(fig, "15_actual_vs_predicted")
print(f"Mean error (bias) on the held-out week: {res.mean() * 1000:+.0f} kW "
      f"({res.mean() * 1000 / test['AC_POWER'].mean():+.1%} of mean output)")

perm = permutation_importance(final_model, X_te, y_te, n_repeats=10, random_state=SEED,
                              scoring="neg_mean_absolute_error", n_jobs=N_JOBS)
imp = pd.Series(perm.importances_mean, index=FEATURE_SETS["full"]).sort_values()
fig, ax = plt.subplots(figsize=(8, 4.4))
ax.barh(imp.index, imp.values, color=C_POWER)
ax.set_xlabel("Increase in MAE when the feature is shuffled (kW)")
ax.set_title("Permutation importance on the held-out week")
show(fig, "16_feature_importance")

# %% [markdown]
# ## 10. Prediction intervals
# Two quantile models (10th and 90th percentile) put a band around each prediction. Quantile models
# trained on only 27 days are over-confident, so the band is calibrated with **conformalized quantile
# regression**. The out-of-fold errors from the day-grouped CV decide how much to widen the band, so
# that about 80 % of real values fall inside it. The lower bound (P10) is used for cautious energy
# decisions in section 12.

# %%
q_params = dict(max_iter=400, learning_rate=0.05, max_leaf_nodes=15, min_samples_leaf=20, random_state=SEED)
q_lo = HistGradientBoostingRegressor(loss="quantile", quantile=0.10, **q_params)
q_hi = HistGradientBoostingRegressor(loss="quantile", quantile=0.90, **q_params)
oof_lo = cross_val_predict(q_lo, X_tr, y_tr, groups=g_tr, cv=CV)
oof_hi = cross_val_predict(q_hi, X_tr, y_tr, groups=g_tr, cv=CV)
conformity = np.maximum(oof_lo - y_tr, y_tr - oof_hi)
CQR_MARGIN = float(np.quantile(conformity, min(1.0, 0.8 * (1 + 1 / len(conformity)))))
q_lo.fit(X_tr, y_tr)
q_hi.fit(X_tr, y_tr)
raw_lo, raw_hi = q_lo.predict(X_te), q_hi.predict(X_te)
test["P10"] = np.clip(np.minimum(raw_lo - CQR_MARGIN, test["PRED"].to_numpy()), 0, None)
test["P90"] = np.maximum(raw_hi + CQR_MARGIN, test["PRED"].to_numpy())
inside = lambda lo, hi: float(((y_te >= lo) & (y_te <= hi)).mean())
raw_coverage = inside(raw_lo, raw_hi)
coverage_80 = inside(test["P10"], test["P90"])
width = (test["P90"] - test["P10"]).mean()
print(f"Raw quantile band:   {raw_coverage:.1%} of held-out values inside (target 80 %)")
print(f"Conformal band:      {coverage_80:.1%} inside, widened by {CQR_MARGIN:.0f} kW each side, "
      f"mean width {width / 1000:.2f} MW")

full_test = feat[feat["DATE"].isin(test_days)].copy()
full_test["ACTUAL"] = df["AC_POWER"]
full_test = full_test.join(test[["PRED", "P10", "P90"]])
fig, ax = plt.subplots(figsize=(12, 4.2))
ax.fill_between(full_test.index, full_test["P10"] / 1000, full_test["P90"] / 1000, color=C_PRED, alpha=0.2,
                label="80 % interval (conformal)")
ax.plot(full_test.index, full_test["ACTUAL"] / 1000, color=C_POWER, lw=1.6, label="Actual")
ax.plot(full_test.index, full_test["PRED"] / 1000, color=C_PRED, lw=1.2, ls="--", label="Predicted")
ax.set_ylabel("Plant AC power (MW)")
ax.set_title("Held-out week: actual vs. predicted, with 80 % interval")
ax.legend(loc="upper right", fontsize=9, ncol=3)
show(fig, "17_holdout_timeseries")

# %% [markdown]
# ## 11. Short-term forecasting (15 to 120 minutes ahead)
# Sections 7 to 10 estimate output from **current** readings (nowcasting). Planning needs output
# **ahead** of time. Here the model sees readings up to time *t* and predicts output at *t + h*.
#
# Two baselines:
# * **Persistence**: output stays as it is now.
# * **Smart persistence**: the sky stays as clear as it is now, scaled by the clear-sky curve at *t + h*.
#
# Two forecasters are tried for each horizon, and the day-grouped CV on the training days picks one
# (the held-out week is not used to choose):
# * **Direct**: gradient boosting predicts output at *t + h*.
# * **Correction**: start from smart persistence and let a ridge regression learn its typical error.
#
# Skill = 1 − RMSE(model) ÷ RMSE(smart persistence). Above 0 means the model beats the baseline.
# The clear-sky curve is learned from the training days only.

# %%
cs = clear_sky_profile(df.loc[~df.index.normalize().isin(test_days), "IRRADIATION"].dropna())
fc_base = feat.copy()
fc_base["AC_NOW"] = df["AC_POWER"]
fc_base["AC_LAG1"] = fc_base["AC_NOW"].shift(1)
fc_base["AC_LAG2"] = fc_base["AC_NOW"].shift(2)
fc_base["CS_NOW"] = cs.values[slot_of(fc_base.index)]
fc_base["KT_NOW"] = (fc_base["IRRADIATION"] / fc_base["CS_NOW"].where(fc_base["CS_NOW"] > 0.05)).clip(0, 1.5).fillna(0.0)
fc_base["KT_MEAN_1H"] = fc_base["KT_NOW"].rolling(STEPS_PER_HOUR, min_periods=1).mean()
fc_base["KT_STD_1H"] = fc_base["KT_NOW"].rolling(STEPS_PER_HOUR, min_periods=2).std().fillna(0.0)
FC_COLS = FEATURE_SETS["full"] + ["AC_NOW", "AC_LAG1", "AC_LAG2", "CS_NOW", "KT_NOW", "KT_MEAN_1H",
                                  "KT_STD_1H", "CS_TARGET", "CS_RATIO", "SMART"]


def forecast_fit_predict(kind, fit_frame, eval_frame):
    if kind == "Direct (gradient boosting)":
        m = HistGradientBoostingRegressor(max_iter=300, learning_rate=0.03, max_leaf_nodes=15,
                                          min_samples_leaf=20, l2_regularization=1.0, random_state=SEED)
        m.fit(fit_frame[FC_COLS], fit_frame["TARGET"])
        return np.clip(m.predict(eval_frame[FC_COLS]), 0, None)
    m = make_pipeline(StandardScaler(), Ridge(alpha=10.0))
    m.fit(fit_frame[FC_COLS], fit_frame["TARGET"] - fit_frame["SMART"])
    return np.clip(eval_frame["SMART"] + m.predict(eval_frame[FC_COLS]), 0, None)


FC_KINDS = ["Direct (gradient boosting)", "Correction (smart persistence + ridge)"]
fc_rows = []
for h in (1, 2, 4, 8):
    f = fc_base.copy()
    f["TARGET"] = f["AC_NOW"].shift(-h)
    f["CS_TARGET"] = cs.values[slot_of(f.index, h)]
    f["CS_RATIO"] = f["CS_TARGET"] / f["CS_NOW"].clip(lower=0.05)
    f["SMART"] = (f["AC_NOW"] * f["CS_RATIO"]).clip(0, CAPACITY_KW)
    f = f[f["CS_TARGET"] > 0.02].dropna(subset=FC_COLS + ["TARGET"])
    tr_f, te_f = f[~f["DATE"].isin(test_days)], f[f["DATE"].isin(test_days)]

    cv_rmse = {}
    for kind in FC_KINDS:
        sq = []
        for i_fit, i_val in CV.split(tr_f, groups=tr_f["DATE"]):
            p = forecast_fit_predict(kind, tr_f.iloc[i_fit], tr_f.iloc[i_val])
            sq.append((p - tr_f["TARGET"].iloc[i_val].to_numpy()) ** 2)
        cv_rmse[kind] = float(np.sqrt(np.concatenate(sq).mean()))
    chosen = min(cv_rmse, key=cv_rmse.get)
    pred = forecast_fit_predict(chosen, tr_f, te_f)
    rmse = lambda p: np.sqrt(mean_squared_error(te_f["TARGET"], p))
    fc_rows.append({"horizon (min)": h * 15, "chosen by CV": chosen.split(" (")[0],
                    "R2 model": r2_score(te_f["TARGET"], pred),
                    "R2 persistence": r2_score(te_f["TARGET"], te_f["AC_NOW"]),
                    "R2 smart persistence": r2_score(te_f["TARGET"], te_f["SMART"]),
                    "Accuracy model (1-WAPE, %)": metrics(te_f["TARGET"], pred)["Accuracy (1-WAPE, %)"],
                    "skill vs smart persistence": 1 - rmse(pred) / rmse(te_f["SMART"])})
forecast = pd.DataFrame(fc_rows).set_index("horizon (min)")
display(forecast.round(3))

r2_cols = ["R2 model", "R2 persistence", "R2 smart persistence"]
fig, ax = plt.subplots(figsize=(8, 4))
ax.plot(forecast.index, forecast["R2 model"], marker="o", lw=2, color=C_PRED, label="AREOS forecast")
ax.plot(forecast.index, forecast["R2 smart persistence"], marker="s", lw=2, color=C_IRR, label="Smart persistence")
ax.plot(forecast.index, forecast["R2 persistence"], marker="^", lw=2, color="grey", label="Persistence")
ax.axhline(holdout.iloc[0]["held-out R2"], color=C_POWER, ls=":", label="Nowcast (current readings)")
ax.set_xticks(forecast.index); ax.set_xlabel("Forecast horizon (minutes ahead)")
ax.set_ylabel("R² on held-out week"); ax.set_ylim(min(0, forecast[r2_cols].values.min()) - 0.05, 1.02)
ax.set_title("Accuracy falls with horizon: clouds are hard to see coming")
ax.legend(fontsize=9, loc="lower left")
show(fig, "18_forecast_horizons")

# %% [markdown]
# ## 12. Energy optimization
# AREOS turns predicted output into a decision every 15 minutes. To apply the plant data to a home,
# output is expressed per unit of plant capacity and scaled to a rooftop system.
#
# | Decision | Rule (home PV vs. household load) | Action |
# |---|---|---|
# | **SOLAR PRIORITY** | PV ≥ load | Run on solar, charge the battery with the surplus |
# | **HYBRID** | 25 % of load ≤ PV < load | Solar plus grid |
# | **GRID ONLY** | PV < 25 % of load | Use the grid, save the battery |
#
# The example home has a **3 kW** rooftop system and a **1.2 kW** average daytime load. Decisions
# from the prediction (and from the cautious P10 bound) are compared with the decisions the true
# output would have given.

# %%
HOME_PV_KW, HOUSE_LOAD_KW, HYBRID_SHARE = 3.0, 1.2, 0.25
LABELS = DECISIONS


def decide(plant_kw):
    return energy_decision(plant_kw, CAPACITY_KW, HOME_PV_KW, HOUSE_LOAD_KW, HYBRID_SHARE)


test["HOME_PV_KW"] = test["PRED"] / CAPACITY_KW * HOME_PV_KW
test["DECISION_TRUE"] = decide(test["AC_POWER"])
test["DECISION"] = decide(test["PRED"])
test["DECISION_CAUTIOUS"] = decide(test["P10"])
acc_point = (test["DECISION"] == test["DECISION_TRUE"]).mean()
acc_cautious = (test["DECISION_CAUTIOUS"] == test["DECISION_TRUE"]).mean()
risky = lambda col: ((test[col] == "SOLAR PRIORITY") & (test["DECISION_TRUE"] != "SOLAR PRIORITY")).mean()
print(f"Decision agreement, point prediction: {acc_point:.1%}  (solar promised but not there: {risky('DECISION'):.1%})")
print(f"Decision agreement, cautious P10:     {acc_cautious:.1%}  (solar promised but not there: {risky('DECISION_CAUTIOUS'):.1%})")
conf = pd.crosstab(pd.Categorical(test["DECISION_TRUE"], LABELS), pd.Categorical(test["DECISION"], LABELS),
                   rownames=["true"], colnames=["predicted"], dropna=False)
display(conf)

one_day = test_days[3]
od = test[test["DATE"] == one_day]
fig, ax = plt.subplots(figsize=(11, 4))
band_colors = {"SOLAR PRIORITY": "#2e8b57", "HYBRID": "#e69f00", "GRID ONLY": "#c0392b"}
for ts, dec in od["DECISION"].items():
    ax.axvspan(ts - pd.Timedelta("7min"), ts + pd.Timedelta("8min"), color=band_colors[dec], alpha=0.18, lw=0)
ax.plot(od.index, od["AC_POWER"] / CAPACITY_KW * HOME_PV_KW, color=C_POWER, lw=2, label="Home PV, actual")
ax.plot(od.index, od["HOME_PV_KW"], color=C_PRED, lw=1.5, ls="--", label="Home PV, predicted")
ax.axhline(HOUSE_LOAD_KW, color="black", lw=1.2, label="Household load")
ax.axhline(HYBRID_SHARE * HOUSE_LOAD_KW, color="black", lw=0.8, ls=":")
for lab, col in band_colors.items():
    ax.plot([], [], color=col, lw=8, alpha=0.4, label=lab)
ax.set_ylabel("kW"); ax.set_title(f"AREOS decisions on {one_day:%d %b %Y} (3 kW rooftop, 1.2 kW load)")
ax.legend(fontsize=8, ncol=3, loc="upper left")
show(fig, "19_energy_decisions")

slot_h = 0.25
solar_used = np.minimum(test["AC_POWER"] / CAPACITY_KW * HOME_PV_KW, HOUSE_LOAD_KW).sum() * slot_h
load_total = HOUSE_LOAD_KW * len(test) * slot_h
print(f"Daylight load covered by solar in the held-out week: {solar_used / load_total:.0%} "
      f"({solar_used:.0f} of {load_total:.0f} kWh)")

# %% [markdown]
# ## 13. Saving the models and exporting the ESP32 model
# Both models are saved to `models/` with their feature list, capacity reference and held-out scores;
# `predict.py` loads them for new sensor readings.
#
# The IoT model is also written as a C header, `esp32/areos_esp32/areos_model.h`, so the ESP32 can
# run the same model on the board. The cell below recomputes the predictions from the exported
# numbers alone and compares them with scikit-learn, to prove the export is exact.

# %%
meta = {"capacity_kw": CAPACITY_KW, "home_pv_kw": HOME_PV_KW, "house_load_kw": HOUSE_LOAD_KW,
        "trained_on": f"Plant 1, {train.index.min():%Y-%m-%d} to {train.index.max():%Y-%m-%d}",
        "model_name": FINAL_NAME}
joblib.dump({**meta, "model": final_model, "features": FEATURE_SETS["full"], "feature_set": "full",
             "holdout_metrics": holdout.iloc[0].to_dict()}, MODEL_DIR / "areos_nowcast.joblib", compress=3)
joblib.dump({**meta, "model": iot_model, "features": FEATURE_SETS["iot"], "feature_set": "iot",
             "holdout_metrics": holdout.iloc[1].to_dict()}, MODEL_DIR / "areos_iot.joblib", compress=3)


def export_c_header(model, features, capacity_kw, path):
    """Write a scikit-learn Pipeline(StandardScaler, SVR-rbf | Ridge) as a self-contained C header."""
    scaler, est = model.steps[0][1], model.steps[-1][1]
    f32 = lambda a: ", ".join(f"{float(v):.9g}f" for v in np.ravel(a))
    lines = [
        "// AREOS on-device model. Generated by areos_pipeline.py, do not edit by hand.",
        f"// Model: {type(est).__name__} on the IoT feature set; output = predicted plant AC power (kW).",
        "// Divide by AREOS_CAPACITY_KW for output per unit of capacity (0..1).",
        "#pragma once", "#include <math.h>", "",
        f"#define AREOS_N_FEATURES {len(features)}",
        "enum AreosFeature {" + ", ".join(f"F_{c.upper()} = {i}" for i, c in enumerate(features)) + "};",
        f"static const float AREOS_CAPACITY_KW = {capacity_kw:.6g}f;",
        f"static const float AREOS_MEAN[AREOS_N_FEATURES] = {{{f32(scaler.mean_)}}};",
        f"static const float AREOS_SCALE[AREOS_N_FEATURES] = {{{f32(scaler.scale_)}}};",
    ]
    if isinstance(est, SVR):
        sv, dual = est.support_vectors_, est.dual_coef_[0]
        gamma = float(getattr(est, "_gamma", est.gamma))
        lines += [f"#define AREOS_N_SV {len(sv)}",
                  f"static const float AREOS_GAMMA = {gamma:.9g}f;",
                  f"static const float AREOS_INTERCEPT = {float(est.intercept_[0]):.9g}f;",
                  f"static const float AREOS_DUAL[AREOS_N_SV] = {{{f32(dual)}}};",
                  "static const float AREOS_SV[AREOS_N_SV][AREOS_N_FEATURES] = {"]
        lines += ["  {" + f32(row) + "}," for row in sv]
        lines += ["};", "",
                  "static inline double areos_predict_kw(const float x[AREOS_N_FEATURES]) {",
                  "  float z[AREOS_N_FEATURES];",
                  "  for (int j = 0; j < AREOS_N_FEATURES; j++) z[j] = (x[j] - AREOS_MEAN[j]) / AREOS_SCALE[j];",
                  "  double y = AREOS_INTERCEPT;",
                  "  for (int i = 0; i < AREOS_N_SV; i++) {",
                  "    double d2 = 0;",
                  "    for (int j = 0; j < AREOS_N_FEATURES; j++) { double d = z[j] - AREOS_SV[i][j]; d2 += d * d; }",
                  "    y += AREOS_DUAL[i] * exp(-AREOS_GAMMA * d2);",
                  "  }",
                  "  return y;", "}"]
        flat = {"kind": "svr", "sv": sv.astype(np.float32), "dual": dual.astype(np.float32),
                "gamma": np.float32(gamma), "b": np.float32(est.intercept_[0])}
    else:
        lines += [f"static const float AREOS_COEF[AREOS_N_FEATURES] = {{{f32(est.coef_)}}};",
                  f"static const float AREOS_INTERCEPT = {float(est.intercept_):.9g}f;", "",
                  "static inline double areos_predict_kw(const float x[AREOS_N_FEATURES]) {",
                  "  double y = AREOS_INTERCEPT;",
                  "  for (int j = 0; j < AREOS_N_FEATURES; j++) y += AREOS_COEF[j] * (x[j] - AREOS_MEAN[j]) / AREOS_SCALE[j];",
                  "  return y;", "}"]
        flat = {"kind": "linear", "coef": est.coef_.astype(np.float32), "b": np.float32(est.intercept_)}
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(lines) + "\n")
    flat.update(mean=scaler.mean_.astype(np.float32), scale=scaler.scale_.astype(np.float32))
    return flat


def predict_from_export(flat, X):
    z = (np.asarray(X, dtype=np.float32) - flat["mean"]) / flat["scale"]
    if flat["kind"] == "svr":
        d2 = ((z[:, None, :].astype(np.float64) - flat["sv"][None, :, :]) ** 2).sum(axis=2)
        return flat["b"] + np.exp(-float(flat["gamma"]) * d2) @ flat["dual"].astype(np.float64)
    return flat["b"] + z.astype(np.float64) @ flat["coef"].astype(np.float64)


HEADER = ROOT / "esp32" / "areos_esp32" / "areos_model.h"
if hasattr(iot_model, "steps") and isinstance(iot_model.steps[-1][1], (SVR, Ridge)):
    flat = export_c_header(iot_model, FEATURE_SETS["iot"], CAPACITY_KW, HEADER)
    X_iot_te = test[FEATURE_SETS["iot"]]
    diff = np.abs(predict_from_export(flat, X_iot_te) - iot_model.predict(X_iot_te))
    n_sv = len(flat["sv"]) if flat["kind"] == "svr" else 0
    print(f"Wrote {HEADER.relative_to(ROOT)} ({HEADER.stat().st_size / 1e3:.0f} kB"
          + (f", {n_sv} support vectors, {n_sv * len(FEATURE_SETS['iot']) * 4 / 1e3:.0f} kB of flash" if n_sv else "") + ")")
    print(f"Exported model vs scikit-learn on the held-out week: max difference {diff.max():.3f} kW "
          f"({diff.max() / CAPACITY_KW * 100:.5f} % of capacity)")
else:
    print("The IoT model is not a scaler + SVR/Ridge pipeline; no C header written.")

sel = tuning.loc[FINAL_NAME]
summary = {
    "selected_model": FINAL_NAME,
    "overfitting_guard_max_gap": MAX_GAP,
    "cv_day_grouped": {"train R2": round(float(sel["train R2"]), 4), "validation R2": round(float(sel["validation R2"]), 4),
                       "gap": round(float(sel["gap"]), 4), "validation MAE (kW)": round(float(sel["validation MAE (kW)"]), 1)},
    "holdout": {k: {m: round(float(v), 4) for m, v in row.items()} for k, row in holdout.iterrows()},
    "interval_80_coverage": {"raw_quantile": round(raw_coverage, 4), "conformal": round(coverage_80, 4),
                             "conformal_margin_kw": round(CQR_MARGIN, 1)},
    "decision_agreement": {"point": round(float(acc_point), 4), "cautious_p10": round(float(acc_cautious), 4)},
    "forecast": {int(k): {m: (v if isinstance(v, str) else round(float(v), 4)) for m, v in row.items()}
                 for k, row in forecast.iterrows()},
    "tuning": {n: {"train R2": round(float(r["train R2"]), 4), "validation R2": round(float(r["validation R2"]), 4),
                   "gap": round(float(r["gap"]), 4), "validation MAE (kW)": round(float(r["validation MAE (kW)"]), 1),
                   "passing": r["settings passing guard"], "best_params": r["best parameters"]}
               for n, r in tuning.iterrows()},
    "previous_version": {k: round(float(v), 4) for k, v in prev.items()},
    "observed_temp_coeff_pct_per_C": round(float(gamma_obs * 100), 3),
    "data": {"train_days": int(train["DATE"].nunique()), "test_days": int(test["DATE"].nunique()),
             "train_rows": len(train), "test_rows": len(test)},
}
(REPORT_DIR / "metrics.json").write_text(json.dumps(summary, indent=2, default=str))
comparison.round(4).to_csv(REPORT_DIR / "model_comparison.csv")
tuning.round(4).to_csv(REPORT_DIR / "tuning_results.csv")
test[["AC_POWER", "PRED", "P10", "P90", "PRED_IOT", "DECISION", "DECISION_TRUE"]].to_csv(
    REPORT_DIR / "holdout_predictions.csv")
for f in sorted(MODEL_DIR.glob("*.joblib")):
    print(f"{f.relative_to(ROOT)}  {f.stat().st_size / 1e3:.0f} kB")
print(f"\nTotal run time: {(time.time() - T0) / 60:.1f} min")

# %% [markdown]
# ## 14. Conclusions

# %%
print("Held-out week (11 to 17 June 2020):")
display(holdout.round({"train R2": 4, "held-out R2": 4, "MAE (kW)": 0, "RMSE (kW)": 0, "nRMSE (%)": 2,
                       "Accuracy (1-WAPE, %)": 2}))

# %% [markdown]
# **Findings (held-out week, 11 to 17 June, never used for training or tuning)**
#
# * **Target met without overfitting.** The final SVR explains **99.5 %** of the variance in plant output
#   (R²) with **97.0 % accuracy** (1 − WAPE). Its training R² is 0.990, so it does as well on unseen days
#   as on the days it learned from. In cross-validation the train–validation gap is 0.001.
# * **What the fix changed.** The previous tree ensemble had a gap of 0.0085 (train R² 0.998 against 0.989
#   on new days) and fails the overfitting guard. The guarded tuning rejected such settings. The SVR it
#   picked is also more accurate: held-out MAE 326 kW against 370 kW.
# * **Where the accuracy comes from.** Irradiance alone already explains about 98 % of output. That is
#   physics, not overfitting. Corrected targets, temperature and cloud features and tuning cut the
#   remaining error by **57 %** against the irradiance-only line and **22 %** against AREOS v1.
# * **The hardware is enough.** The IoT model (irradiance + air temperature + clock) scores R² 0.9945.
#   It is exported to `esp32/areos_esp32/areos_model.h` (1,046 support vectors, 38 kB of flash) and
#   matches scikit-learn exactly. On the board it depends on how well the LDR is calibrated.
# * **Honest uncertainty.** Raw quantile bands covered only 61 % of outcomes. Conformal calibration brings
#   the 80 % band to 87 % coverage.
# * **Useful decisions.** The energy decision from the prediction matches the decision from the true
#   output **98.4 %** of the time. The cautious P10 rule never promised solar that was not there.
# * **Forecasting is harder.** R² falls from 0.86 at 15 minutes ahead to 0.70 at 2 hours ahead, because
#   point sensors cannot see clouds coming. AREOS still beats smart persistence at every horizon (3 to
#   21 % lower RMSE).
#
# **Why the score is above 0.94.** A score this high from a well-validated model is a property of the
# task: estimating output from the plant's own irradiance sensor at the same moment. A harder task scores
# lower on its own, as the forecasts above do (0.70 to 0.86). Pushing this model down to 0.94 would only
# make it worse; it would not make it more honest.
#
# **Limitations.** 34 days from one season (May to June) at one plant; 7 test days. Household scaling
# assumes a rooftop system follows the plant's irradiance-to-output curve. Low-cost sensors such as the
# LDR and DHT11 need calibration before their readings match the plant's sensors.
#
# **Next steps.** Test on Plant 2 for cross-site robustness; add sky-camera or satellite cloud data to
# extend useful forecasts; log the ESP32's own readings and retrain on them.
