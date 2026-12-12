"""Build the website's data and image assets from the AREOS repository.

Run from the website folder after `python areos_pipeline.py` has produced the reports:

    python scripts/prepare_assets.py --pdf path/to/IOT_PROJECT.pdf

Inputs (relative to the repository root):
    reports/holdout_predictions.csv     held-out week predictions (written by the pipeline)
    data/raw/Plant_1_Weather_Sensor_Data.csv
    reports/metrics.json
    reports/figures/*.png

Outputs (inside website/):
    lib/data/heldout.json               7 held-out days, 15-minute slots, MW values
    lib/data/metrics.json               the metrics the site quotes
    public/figures/<name>-{720,1400}.webp
    public/slides/slide-<n>-{800,1600}.webp
    public/AREOS-presentation.pdf
"""
import argparse
import json
import shutil
import subprocess
import tempfile
from pathlib import Path

import pandas as pd
from PIL import Image

SITE = Path(__file__).resolve().parents[1]
ROOT = SITE.parent
CODES = {"GRID ONLY": 0, "HYBRID": 1, "SOLAR PRIORITY": 2}


def heldout():
    h = pd.read_csv(ROOT / "reports/holdout_predictions.csv", parse_dates=["DATE_TIME"])
    w = pd.read_csv(ROOT / "data/raw/Plant_1_Weather_Sensor_Data.csv")
    w["DATE_TIME"] = pd.to_datetime(w["DATE_TIME"])
    m = h.merge(w[["DATE_TIME", "IRRADIATION", "AMBIENT_TEMPERATURE", "MODULE_TEMPERATURE"]],
                on="DATE_TIME", how="left")
    days = []
    for day, g in m.groupby(m.DATE_TIME.dt.date):
        rows = []
        for r in g.itertuples():
            rows.append([
                r.DATE_TIME.strftime("%H:%M"),
                round(float(r.IRRADIATION), 3),
                round(float(r.AMBIENT_TEMPERATURE), 1),
                round(float(r.MODULE_TEMPERATURE), 1),
                round(r.AC_POWER / 1000, 3),
                round(max(r.PRED, 0) / 1000, 3),
                round(max(r.P10, 0) / 1000, 3),
                round(max(r.P90, 0) / 1000, 3),
                CODES[r.DECISION],
                CODES[r.DECISION_TRUE],
            ])
        days.append({"date": str(day), "label": pd.Timestamp(day).strftime("%a %d %b"), "rows": rows})
    out = {
        "columns": ["time", "irr", "ambient", "module", "actualMW", "predMW", "p10MW", "p90MW",
                    "decision", "decisionTrue"],
        "decisions": list(CODES),
        "heroDate": "2020-06-15",
        "days": days,
    }
    (SITE / "lib/data/heldout.json").write_text(json.dumps(out, separators=(",", ":")))
    print("heldout.json", sum(len(d["rows"]) for d in days), "slots")


def metrics():
    m = json.loads((ROOT / "reports/metrics.json").read_text())
    keep = {k: m[k] for k in ["selected_model", "overfitting_guard_max_gap", "cv_day_grouped",
                              "holdout", "interval_80_coverage", "decision_agreement", "forecast",
                              "tuning"] if k in m}
    (SITE / "lib/data/metrics.json").write_text(json.dumps(keep, indent=1))


def to_webp(src, dst_stem, widths, quality=82):
    im = Image.open(src).convert("RGB")
    for wdt in widths:
        h = round(im.height * wdt / im.width)
        im.resize((wdt, h), Image.LANCZOS).save(f"{dst_stem}-{wdt}.webp", "WEBP",
                                                 quality=quality, method=6)
    return im.width, im.height


def figures():
    out = SITE / "public/figures"
    out.mkdir(parents=True, exist_ok=True)
    sizes = {}
    for p in sorted((ROOT / "reports/figures").glob("*.png")):
        w, h = to_webp(p, out / p.stem, [720, 1400])
        sizes[p.stem] = [w, h]
    (SITE / "lib/data/figure-sizes.json").write_text(json.dumps(sizes, indent=1))
    print(len(sizes), "figures")


def slides(pdf):
    out = SITE / "public/slides"
    out.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        subprocess.run(["pdftoppm", "-r", "150", "-png", str(pdf), f"{tmp}/s"], check=True)
        pages = sorted(Path(tmp).glob("s-*.png"), key=lambda p: int(p.stem.split("-")[1]))
        for i, p in enumerate(pages, 1):
            to_webp(p, out / f"slide-{i}", [800, 1600], quality=80)
    shutil.copy(pdf, SITE / "public/AREOS-presentation.pdf")
    print(len(pages), "slides")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--pdf", help="presentation PDF to render into slides")
    a = ap.parse_args()
    heldout()
    metrics()
    figures()
    if a.pdf:
        slides(Path(a.pdf))
