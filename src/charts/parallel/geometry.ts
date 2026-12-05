/**
 * Smooth and bundled lines, following the construction used for the course bundling slides
 * (Slides/Bundling/build.cjs): knots alternate between the measured value on each axis and an
 * intermediate point halfway between axes; the intermediate point is the record's own midpoint q,
 * pulled toward its group's mean midpoint c by β: q′ = (1 − β)·q + β·c. A cubic Bézier passes
 * through the knots with shared finite-difference tangents. β = 0 gives smooth curves (q′ = q),
 * not straight lines. Axis intersections never move. A simplified teaching adaptation of
 * midpoint-attraction bundling (Heinrich et al. 2012), not the paper's exact control-axis construction.
 */

export const attract = (q: number, c: number, beta: number) => (Number.isNaN(c) ? q : (1 - beta) * q + beta * c);

/** Knots for one unbroken run: [x, y] pairs, axis points at even indices. */
export function knots(xs: ArrayLike<number>, ys: ArrayLike<number>, mids: ArrayLike<number>): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < xs.length; i++) {
    out.push([xs[i], ys[i]]);
    if (i < xs.length - 1) out.push([(xs[i] + xs[i + 1]) / 2, mids[i]]);
  }
  return out;
}

/** Cubic segments [c1x, c1y, c2x, c2y, x, y] through the knots (finite-difference tangents, clamped ends). */
export function bezierSegments(pts: [number, number][]): number[][] {
  const tang = pts.map((_, i) => {
    const l = pts[Math.max(0, i - 1)], r = pts[Math.min(pts.length - 1, i + 1)];
    return r[0] === l[0] ? 0 : (r[1] - l[1]) / (r[0] - l[0]);
  });
  const segs: number[][] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1], dx = (b[0] - a[0]) / 3;
    segs.push([a[0] + dx, a[1] + dx * tang[i], b[0] - dx, b[1] - dx * tang[i + 1], b[0], b[1]]);
  }
  return segs;
}
