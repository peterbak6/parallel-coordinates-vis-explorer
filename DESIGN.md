# Parallel Coordinates Vis Explorer: design

## Principles (shared with Map / Time / Scatterplot Vis Explorer)
- **Tools, not answers.** The tool gives students the means (axes, scales, colour, brushes, inspection); the students do the analytical tasks. It never computes the answer to a lecture question for them.
- One page. A large chart dominates; a narrow left panel holds compact controls.
- Options that do not apply are **visibly disabled with a reason**, never silently hidden or changed.
- Every availability rule is decided once, in `spec.ts` `resolve()`.
- **Missing is never zero.** A missing value breaks the line, with a short stub on each side; the subtitle counts the records affected, and each axis shows how many values it is missing.
- Units, ranges and opacity are stated in the title, subtitle, axis labels or legend.
- Visual language: white, charcoal `#373335`, muted context, orange `#d94722` for active controls and (later) selections. Lines without a Color column are blue-grey `#527c91`, so orange stays free for selections.

## Build steps
1. **First chart and basic controls** (done)
   - Axes: checkbox list of every column. Shown axes are numbered in drawing order; a new axis is added on the right. At least two axes; a categorical column with more than 30 categories is disabled with a reason. "Dataset default axes" restores the suggestion.
   - Axes can be numeric (independent linear range, nice data extent) or categorical (evenly spaced categories, first category at the top; declared ordinal order kept).
   - Color: a categorical column (or a numeric one with ≤ 12 distinct integers), ColorBrewer palette, legend with counts. Larger groups are drawn first so small groups stay visible.
   - Opacity is set automatically from the number of lines and stated in the subtitle.
2. **Drawing and axis interaction** (this version)
   - **A. Axes**: the panel lists every column on one tight line (shown axes first, numbered in drawing order) in a scrolling list. Drag a title sideways to reorder (live; ← / → on a focused title). Under each title: the unit, then **linear / log** (click to switch; refused with a reason when the range reaches zero) and the **direction arrow** (click to invert; inverted axes turn orange). Categorical axes show **freq. / order / A–Z** instead. A numeric column's "numeric" tag switches it to **categories** (each distinct value one category, in numeric order; at most 30 values) and back; it then also colours as categories.
   - **B. Scale**: axis range *Independent* (own data range) · *Fixed* (ranges declared by the dataset, e.g. the slides' Iris ranges in cm; end values labelled) · *Shared unit* (one range for all shown axes with the same unit). Ranges, log axes and inversions are listed in the subtitle.
   - **C. Lines**: *Straight* · *Smooth* · *Bundled* with strength β. Smooth and bundled use the construction of the course bundling slides (knots at each axis and halfway; the halfway point pulled toward the group's mean midpoint by β; Bézier through the knots with finite-difference tangents). Axis crossings never move; β = 0 gives smooth curves. Bundling needs a categorical Color column (supplied groups). Opacity *Auto* or manual, line width, missing values *Break line* or *Complete only* (left-out records counted).
   - **D. Colour**: categorical columns use a qualitative palette; numeric columns an ordered (sequential) scale: one shade per value for integers with ≤ 12 values, otherwise equal-width classes (2–9) or continuous. Legend entries are multi-select highlights: other lines become faint grey context.
   - Every line is stroked separately so overlapping lines accumulate opacity (darker = more lines). While an axis is dragged, large datasets show an evenly spaced sample of at most 2,000 lines; the full drawing returns on release.
   - **Range brushing** (first piece of F): drag along an axis to brush; drag inside a brush to move it, at its edge to resize; click the axis outside it to remove it; Esc clears all. Brushes are stored in data units (they survive reorder, inversion and scale changes) and combine with **AND**; a record missing a value on a brushed axis is not selected. Selected lines keep their colour, the rest become faint grey context. The selection bar states each constraint, the count and, for up to 12 records, their ids. Checked against the slides: petal length ≥ 5 → 9 records; AND sepal length < 6.5 → I101, I102, I104.
3. **Analysis tools** (next): more selection (OR, NOT, angular brushes), record inspection, analysis overlays. Designed as tools students apply.

The full controls plan and its link to the lecture slides is in the course project ("Teaching material": `parallelcoordinates-controls-plan.md`).
