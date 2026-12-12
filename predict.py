"""Predict solar output and energy decisions from weather-sensor readings with a trained AREOS model.

Examples
--------
Predict one day from the Kaggle weather file:
    python predict.py --input data/raw/Plant_1_Weather_Sensor_Data.csv --date 2020-06-15

Your own sensor log (for example from the AREOS board), saved to a file:
    python predict.py --input my_sensor_log.csv --home-pv-kw 5 --load-kw 2 --out decisions.csv

Input CSV columns
-----------------
DATE_TIME            timestamp, readings every 15 minutes
IRRADIATION          irradiance in kW/m2 (calibrate an LDR against a reference meter first)
AMBIENT_TEMPERATURE  air temperature in deg C (DHT11)
MODULE_TEMPERATURE   optional panel temperature in deg C

With MODULE_TEMPERATURE the full model is used; without it, the IoT model (irradiance + air
temperature + clock). Each prediction uses the previous hour of readings, so include at least one
hour before the first time you care about.
"""

import argparse
import sys
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))
from areos_features import DECISIONS, add_features, energy_decision  # noqa: E402


def load_readings(path, dayfirst=False):
    raw = pd.read_csv(path, comment="#")
    missing = {"DATE_TIME", "IRRADIATION", "AMBIENT_TEMPERATURE"} - set(raw.columns)
    if missing:
        raise SystemExit(f"Input is missing columns: {', '.join(sorted(missing))}")
    raw["DATE_TIME"] = pd.to_datetime(raw["DATE_TIME"], dayfirst=dayfirst, format="mixed")
    cols = [c for c in ("IRRADIATION", "AMBIENT_TEMPERATURE", "MODULE_TEMPERATURE") if c in raw.columns]
    # Several sensors at one timestamp: average them
    return raw.groupby("DATE_TIME")[cols].mean().sort_index()


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--input", required=True, help="CSV of sensor readings (see columns above)")
    ap.add_argument("--date", help="only report this day, e.g. 2020-06-15")
    ap.add_argument("--model", help="model file (default: chosen from the input columns)")
    ap.add_argument("--home-pv-kw", type=float, default=None, help="rooftop PV size in kW (default: from model)")
    ap.add_argument("--load-kw", type=float, default=None, help="household load in kW (default: from model)")
    ap.add_argument("--dayfirst", action="store_true", help="dates are written day first (15-05-2020)")
    ap.add_argument("--out", help="save the predictions to this CSV")
    args = ap.parse_args(argv)

    readings = load_readings(args.input, args.dayfirst)
    has_module = "MODULE_TEMPERATURE" in readings.columns
    model_path = Path(args.model) if args.model else ROOT / "models" / (
        "areos_nowcast.joblib" if has_module else "areos_iot.joblib")
    if not model_path.exists():
        raise SystemExit(f"{model_path} not found. Train first: python areos_pipeline.py")
    bundle = joblib.load(model_path)
    home_pv = args.home_pv_kw if args.home_pv_kw is not None else bundle["home_pv_kw"]
    load = args.load_kw if args.load_kw is not None else bundle["house_load_kw"]

    feats = add_features(readings)
    if args.date:
        feats = feats.loc[args.date]
        if feats.empty:
            raise SystemExit(f"No readings on {args.date}")

    X = feats[bundle["features"]]
    daylight = feats["IRRADIATION"] > 0
    usable = daylight & X.notna().all(axis=1)
    pred = pd.Series(np.nan, index=feats.index)
    pred[~daylight & feats["IRRADIATION"].notna()] = 0.0          # no sun, no output
    if usable.any():
        pred[usable] = np.clip(bundle["model"].predict(X[usable]), 0, None)

    out = pd.DataFrame({
        "IRRADIATION": feats["IRRADIATION"].round(3),
        "PLANT_AC_KW_PRED": pred.round(1),
        "PER_UNIT": (pred / bundle["capacity_kw"]).round(3),
        "HOME_PV_KW_PRED": (pred / bundle["capacity_kw"] * home_pv).round(2),
    })
    out["DECISION"] = np.where(pred.notna(), energy_decision(pred.fillna(0), bundle["capacity_kw"], home_pv, load),
                               "NO DATA")

    print(f"Model: {model_path.name} ({bundle['model_name']}, {bundle['feature_set']} features; "
          f"held-out R2 {bundle["holdout_metrics"].get("held-out R2", bundle["holdout_metrics"].get("R2", float("nan"))):.3f})")
    print(f"Home system: {home_pv:g} kW PV, {load:g} kW load\n")
    shown = out[out["IRRADIATION"] > 0] if len(out) > 40 else out
    print(shown.to_string())
    slot_h = 0.25
    print(f"\nPredicted plant energy: {out['PLANT_AC_KW_PRED'].sum() * slot_h / 1000:.1f} MWh "
          f"| home PV energy: {out['HOME_PV_KW_PRED'].sum() * slot_h:.1f} kWh")
    hours = out["DECISION"].value_counts().reindex(DECISIONS, fill_value=0) * slot_h
    print("Hours per decision: " + ", ".join(f"{k} {v:g} h" for k, v in hours.items() if k != "GRID ONLY") +
          f", GRID ONLY {hours['GRID ONLY']:g} h (incl. night)")
    if args.out:
        out.to_csv(args.out)
        print(f"Saved {args.out}")


if __name__ == "__main__":
    main()
