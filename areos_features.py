"""Feature engineering for AREOS, shared by training (areos_pipeline.py) and inference (predict.py).

Every feature uses only the current reading and earlier ones, so the same code can run
live on sensor data. Input: a DataFrame indexed by timestamp at 15-minute spacing with
columns IRRADIATION (kW/m2) and AMBIENT_TEMPERATURE (deg C), plus MODULE_TEMPERATURE
(deg C) when a panel-temperature sensor is available.
"""

import numpy as np
import pandas as pd

FREQ = "15min"
STEPS_PER_HOUR = 4
TEMP_COEFF = -0.0045   # power temperature coefficient of crystalline-silicon PV, per deg C
NOCT = 45.0            # nominal operating cell temperature (deg C) used to estimate panel temperature

# Full plant sensor set: irradiation, ambient and module temperature, clock
FULL_FEATURES = [
    "IRRADIATION", "AMBIENT_TEMPERATURE", "MODULE_TEMPERATURE",
    "module_minus_ambient", "irr_temp_corrected",
    "tod_sin", "tod_cos",
    "irr_lag1", "irr_ramp", "irr_mean_1h", "irr_std_1h",
]

# Sensor-parity set: only what the AREOS hardware measures
# (LDR -> irradiance, DHT11 -> ambient temperature) plus the clock.
IOT_FEATURES = [
    "IRRADIATION", "AMBIENT_TEMPERATURE", "irr_temp_corrected_est",
    "tod_sin", "tod_cos",
    "irr_lag1", "irr_ramp", "irr_mean_1h", "irr_std_1h",
]

FEATURE_SETS = {"full": FULL_FEATURES, "iot": IOT_FEATURES}

FEATURE_DESCRIPTIONS = {
    "IRRADIATION": "Measured irradiance (kW/m2)",
    "AMBIENT_TEMPERATURE": "Air temperature (deg C)",
    "MODULE_TEMPERATURE": "Panel temperature (deg C)",
    "module_minus_ambient": "Panel heating above air temperature (deg C)",
    "irr_temp_corrected": "Irradiance x (1 + gamma (T_module - 25)): output after temperature derating",
    "irr_temp_corrected_est": "Same, with T_module estimated from air temperature by the NOCT model",
    "tod_sin": "Time of day, sine (cyclical)",
    "tod_cos": "Time of day, cosine (cyclical)",
    "irr_lag1": "Irradiance 15 min earlier",
    "irr_ramp": "Change in irradiance over the last 15 min (cloud edges)",
    "irr_mean_1h": "Mean irradiance over the last hour",
    "irr_std_1h": "Irradiance variability over the last hour (cloudiness)",
}


def to_regular_grid(df):
    """Sort, drop duplicate timestamps and reindex to a regular 15-minute grid.

    Missing intervals become NaN rows, so shift() and rolling() always mean 15 minutes.
    """
    out = df.sort_index()
    out = out[~out.index.duplicated(keep="first")]
    return out.asfreq(FREQ)


def add_features(df, temp_coeff=TEMP_COEFF, noct=NOCT):
    """Return a copy of ``df`` (on a regular 15-min grid) with all AREOS features added."""
    out = to_regular_grid(df).copy()
    t = out.index
    hours = t.hour + t.minute / 60.0
    out["tod_sin"] = np.sin(2 * np.pi * hours / 24.0)
    out["tod_cos"] = np.cos(2 * np.pi * hours / 24.0)

    g = out["IRRADIATION"]
    ta = out["AMBIENT_TEMPERATURE"]

    # Sensor history (past only)
    out["irr_lag1"] = g.shift(1)
    out["irr_ramp"] = g - g.shift(1)
    out["irr_mean_1h"] = g.rolling(STEPS_PER_HOUR, min_periods=2).mean()
    out["irr_std_1h"] = g.rolling(STEPS_PER_HOUR, min_periods=2).std()

    # Physics: panel output falls ~0.45 % per deg C above 25 deg C
    t_module_est = ta + (noct - 20.0) / 0.8 * g          # NOCT model, G in kW/m2
    out["irr_temp_corrected_est"] = g * (1.0 + temp_coeff * (t_module_est - 25.0))
    if "MODULE_TEMPERATURE" in out.columns:
        tm = out["MODULE_TEMPERATURE"]
        out["module_minus_ambient"] = tm - ta
        out["irr_temp_corrected"] = g * (1.0 + temp_coeff * (tm - 25.0))
    return out


def clear_sky_profile(irradiation, smooth_slots=3):
    """Empirical clear-sky irradiance per 15-minute time-of-day slot.

    The 95th percentile of irradiance in each slot across the given days, lightly smoothed.
    Fit it on training days only. Returns a Series indexed by slot (0..95).
    """
    slots = irradiation.index.hour * STEPS_PER_HOUR + irradiation.index.minute // 15
    prof = irradiation.groupby(slots).quantile(0.95).reindex(range(24 * STEPS_PER_HOUR)).fillna(0.0)
    prof = prof.rolling(smooth_slots, center=True, min_periods=1).mean()
    return prof.clip(lower=0.0)


def slot_of(index, steps_ahead=0):
    """15-minute slot number (0..95) of each timestamp, optionally shifted forward."""
    shifted = index + pd.Timedelta(minutes=15 * steps_ahead)
    return np.asarray(shifted.hour * STEPS_PER_HOUR + shifted.minute // 15)


DECISIONS = ["GRID ONLY", "HYBRID", "SOLAR PRIORITY"]


def energy_decision(plant_kw, capacity_kw, home_pv_kw=3.0, load_kw=1.2, hybrid_share=0.25):
    """Map predicted plant output to an energy-use decision for a home rooftop system.

    Output is turned into a per-unit value (plant output / plant capacity) and scaled to the
    home system size, then compared with the household load:
      SOLAR PRIORITY  home PV >= load                      run on solar, charge battery with surplus
      HYBRID          hybrid_share x load <= PV < load      solar plus grid
      GRID ONLY       PV < hybrid_share x load              grid only, save the battery
    """
    home_pv = np.asarray(plant_kw, dtype=float) / capacity_kw * home_pv_kw
    return np.where(home_pv >= load_kw, "SOLAR PRIORITY",
                    np.where(home_pv >= hybrid_share * load_kw, "HYBRID", "GRID ONLY"))
