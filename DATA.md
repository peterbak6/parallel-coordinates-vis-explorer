# Data

Raw files go in `data/` (unedited). `python3 scripts/prepare_data.py` writes the files the app loads into `public/data/`
(format repairs and documented row filters only, values unchanged); they are listed in `public/data/manifest.json`.

## Manifest entry (parallel coordinates part)
```json
"defaults": {"parallel": {
  "axes": ["sepalLength", "sepalWidth", "petalLength", "petalWidth", "species"], "color": "species",
  "domains": {"sepalLength": [4, 8], "sepalWidth": [2, 4.5], "petalLength": [1, 7], "petalWidth": [0, 2.5]},
  "log": [], "invert": []
}}
```
- `axes`: suggested axis order. Unknown columns, the id column and categorical columns with more than 30 categories are ignored.
- `color`: suggested Color column, or `null` for none. Omitted: the first categorical column with 2–12 groups.
- `domains`: fixed ranges for the *Fixed* range mode, in data units. Used only where the range covers all of the column's data.
- `log`, `invert`: axes that start on a log scale or inverted (students can change both).
- Columns, labels, units, ordinal `order`, `hidden` and `idColumn` work as in scatterplot-vis-explorer.

## Datasets
| id | Rows | Source | Notes |
| --- | --- | --- | --- |
| iris-course | 30 | Fisher (1936), Iris, [UCI](https://doi.org/10.24432/C56C76), CC BY 4.0 | The lecture's teaching subset: UCI rows 1–10, 51–60, 101–110 (ten per species). Values as embedded in the course demo `iris-parallel-coordinates.html`. id: I001–I150 = UCI row |
| iris | 150 | same | All 150 records |
| cwur | 2,000 | [Kaggle · World University Rankings](https://www.kaggle.com/datasets/mylesoneill/world-university-rankings) | Copied from scatterplot-vis-explorer: 2014 and 2015 only; rank columns 1 = best |
| patients | 10,000 | [Kaggle · Global Patient Health Lifestyle Risk](https://www.kaggle.com/datasets/strsheraz/global-patient-health-lifestyle-risk) | Copied from scatterplot-vis-explorer; ordinal levels declared in the manifest |

Licences for the Kaggle datasets are not yet recorded.
