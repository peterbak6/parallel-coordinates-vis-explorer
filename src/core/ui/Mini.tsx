import type {ReactNode} from 'react';

/** Compact schematics in the course's charcoal/orange visual grammar. */
export function Mini({kind, compact = false}: {kind: string; compact?: boolean}) {
  const c = 'currentColor', soft = '#ddd8d2';
  const axes = <path d="M8 4 V35 H70" fill="none" stroke={soft} strokeWidth="1.5" />;
  const dots = (pts: number[][], r = 2.2, o = 0.85) => pts.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={r} fill={c} opacity={o} />);
  const cloud = [[16, 27], [22, 24], [26, 28], [30, 19], [34, 22], [38, 16], [44, 18], [48, 12], [54, 14], [60, 9], [28, 25], [41, 21]];
  const hex = (x: number, y: number, o: number, k: number) => <path key={k} d={`M${x} ${y - 6}l5.2 3v6l-5.2 3l-5.2 -3v-6Z`} fill={c} opacity={o} />;
  const pcAxes = <path d="M10 4V36M38 4V36M66 4V36" stroke={soft} strokeWidth="1.5" />;
  const content: Record<string, ReactNode> = {
    straight: <>{pcAxes}<path d="M10 10L38 26L66 14M10 30L38 12L66 28" fill="none" stroke={c} strokeWidth="1.4" /></>,
    smooth: <>{pcAxes}<path d="M10 10C19 13 29 23 38 26S57 17 66 14M10 30C19 26 29 15 38 12S57 25 66 28" fill="none" stroke={c} strokeWidth="1.4" /></>,
    bundled: <>{pcAxes}<path d="M10 8C20 18 28 20 38 22S56 20 66 12M10 14C20 20 28 20 38 24S56 20 66 16M10 32C20 22 30 14 38 14S56 22 66 30" fill="none" stroke={c} strokeWidth="1.3" /></>,
    points: <>{axes}{dots(cloud)}</>,
    heatmap: <>{axes}{[[20, 26, .25], [30.4, 26, .55], [25.2, 17, .5], [35.6, 17, 1], [46, 17, .7], [40.8, 8, .45], [51.2, 8, .3], [56.4, 17, .2]].map(([x, y, o], i) => hex(x, y, o, i))}</>,
    clusters: <>{axes}
      <ellipse cx="24" cy="25" rx="11" ry="7" fill="none" stroke={c} strokeWidth="1.2" strokeDasharray="2 2" />
      <ellipse cx="51" cy="13" rx="12" ry="7" fill="none" stroke={c} strokeWidth="1.2" strokeDasharray="2 2" />
      {dots([[18, 26], [22, 23], [26, 27], [29, 24], [21, 28]])}{dots([[44, 14], [49, 11], [54, 13], [57, 10], [50, 16]])}{dots([[38, 30], [64, 26]], 1.8, 0.35)}</>,
    linear: <><path d="M10 34 H68" stroke={soft} strokeWidth="1.5" />{[10, 24.5, 39, 53.5, 68].map(x => <path key={x} d={`M${x} 30 V34`} stroke={c} strokeWidth="1.5" />)}</>,
    log: <><path d="M10 34 H68" stroke={soft} strokeWidth="1.5" />{[10, 27, 37, 44, 49, 53, 68].map(x => <path key={x} d={`M${x} 30 V34`} stroke={c} strokeWidth="1.5" />)}</>,
    sqrt: <><path d="M10 34 H68" stroke={soft} strokeWidth="1.5" />{[10, 31, 45, 57, 68].map(x => <path key={x} d={`M${x} 30 V34`} stroke={c} strokeWidth="1.5" />)}</>,
  };
  return <svg viewBox={compact ? '0 0 76 40' : '0 0 76 40'} aria-hidden="true" className={compact ? 'control-schematic' : undefined}>{content[kind] ?? axes}</svg>;
}
