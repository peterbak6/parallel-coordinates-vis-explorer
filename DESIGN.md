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
1. **First chart and basic controls** (this version)
   - Axes: checkbox list of every column. Shown axes are numbered in drawing order; a new axis is added on the right. At least two axes; a categorical column with more than 30 categories is disabled with a reason. "Dataset default axes" restores the suggestion.
   - Axes can be numeric (independent linear range, nice data extent) or categorical (evenly spaced categories, first category at the top; declared ordinal order kept).
   - Color: a categorical column (or a numeric one with ≤ 12 distinct integers), ColorBrewer palette, legend with counts. Larger groups are drawn first so small groups stay visible.
   - Opacity is set automatically from the number of lines and stated in the subtitle.
2. **Drawing and axis interaction** (next): axis order (drag, keyboard), direction (invert), scale (linear/log; independent, fixed or shared range), lines (straight/smooth/bundled, opacity, width, missing-value handling), colour (binned numeric colour, legend highlight).
3. **Analysis tools**: selection (brushes), record inspection, analysis overlays. Designed after step 2, as tools students apply.

The full controls plan and its link to the lecture slides is in the course project ("Teaching material": `parallelcoordinates-controls-plan.md`).
