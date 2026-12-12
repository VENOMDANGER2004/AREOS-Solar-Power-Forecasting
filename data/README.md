# Dataset

AREOS uses the Kaggle dataset **Solar Power Generation Data** by Ani Kannal:
https://www.kaggle.com/datasets/anikannal/solar-power-generation-data

The files are not stored in this repository. Put them in `data/raw/`:

```
data/raw/
├── Plant_1_Generation_Data.csv        68,778 rows: 22 inverters, 15-min readings
├── Plant_1_Weather_Sensor_Data.csv     3,182 rows: irradiation, ambient and module temperature
├── Plant_2_Generation_Data.csv        (not used by the current model)
└── Plant_2_Weather_Sensor_Data.csv    (not used by the current model)
```

## Ways to get it

**Kaggle website:** open the link above, click *Download*, and unzip into `data/raw/`.

**Kaggle command line** (needs an API token in `~/.kaggle/kaggle.json`):

```bash
pip install kaggle
kaggle datasets download -d anikannal/solar-power-generation-data -p data/raw --unzip
```

**Kaggle notebooks:** add the dataset to the notebook. The pipeline finds
`/kaggle/input/solar-power-generation-data` automatically.

**Anywhere else:** set the `AREOS_DATA` environment variable to the folder holding the CSV files,
or pass the folder to the script: `python areos_pipeline.py path/to/folder`.
