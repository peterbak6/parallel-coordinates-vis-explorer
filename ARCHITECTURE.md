# Architecture

```
src/
  core/                      chart-agnostic, copied from scatterplot-vis-explorer (not shared code)
    data/       types.ts     columnar Table / Column model (Float64Array, Int32Array codes; NaN / -1 = missing)
                infer.ts     records → Table, kind inference, metadata overrides
                load.ts      manifest + CSV/TSV/JSON loading
                manifest.ts  dataset description; `defaults.<chart>` holds each chart's own shape
                identity.ts  rows of the same item (id column)
    encoding/   channels.ts  ChannelDef + which columns fit a channel (with reasons)
                categories.ts, scales.ts (unitScale, categorical colour), palettes.ts, format.ts, selection.ts
    render/     canvas.ts    DPR-aware canvas, rAF redraw coalescing
                layers.ts    Layer<F>: one visual concern per layer, drawn in order
    ui/                      Choice / Group / ColumnSelect / Slider / Palettes, legends, tooltip
  charts/parallel/
    spec.ts                  channels (axes, color), settings, resolve(): every availability rule
    model.ts                 Table + resolved settings → per-axis unit positions (Float32Array, NaN = missing),
                             colour batches, gap counts; runs() splits a line at missing values (pure)
    brush.ts                 brushes in data units, AND selection, brush ↔ pixels, readable constraints (pure)
    derive.ts                numeric columns switched to categories → the table the chart works with (pure)
    geometry.ts              smooth/bundled curves: knots, β attraction, Bézier segments (pure; as in the bundling slides)
    layout.ts                axis x positions, plot top/bottom, title wrapping (pure)
    layers/                  polylines.ts strokes each row (straight/smooth/bundled, highlight, drag preview); frame.ts
    ParallelView.tsx         canvas for lines + SVG for axes, ticks, titles, units, missing counts
    ParallelControls.tsx     left panel
  App.tsx                    header, dataset picker, title/subtitle, legend, footer
```

## Data flow
```
manifest → loadDataset → Table
Table + asCategories → deriveTable()  switched numeric columns become categorical (values unchanged)
Table + settings → resolve()      axis specs (order, invert, log, range source), colour scheme, line options + reasons
                 → buildModel()   u ∈ [0,1] per axis and row (inversion applied; NaN = missing), colour classes and
                                  batches, group midpoints for bundling                         (on axis/colour change)
width            → layout()       axis x, plot top/bottom                                      (on resize)
                 → layers.draw()  one canvas path per colour batch
```

## Rules of thumb
- **Pure first.** Data and geometry logic are plain functions with `node --test` tests; components only wire them up.
- **One resolve.** Availability rules and their reasons are decided once in `spec.ts`.
- **Layers don't compute.** If a layer needs new data, add it to the model.
- **Core never imports from charts.**
