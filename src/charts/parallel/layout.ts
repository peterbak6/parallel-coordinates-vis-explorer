/** Chart geometry in CSS pixels; pure so it can be tested and reused by future interactions. */
export interface Layout {
  width: number;
  height: number;
  /** Axis x positions, in axis order. */
  x: number[];
  top: number;
  bottom: number;
  /** Horizontal room per axis label. */
  labelWidth: number;
}

export const MARGIN = {left: 56, right: 96, top: 80, bottom: 34};

export function chartHeight(width: number): number {
  return Math.round(Math.max(380, Math.min(600, width * 0.52)));
}

export function layout(width: number, axisCount: number): Layout {
  const height = chartHeight(width);
  const span = Math.max(1, width - MARGIN.left - MARGIN.right);
  const step = axisCount > 1 ? span / (axisCount - 1) : 0;
  const x = Array.from({length: axisCount}, (_, i) => MARGIN.left + i * step);
  return {width, height, x, top: MARGIN.top, bottom: height - MARGIN.bottom, labelWidth: Math.max(48, Math.min(180, step - 10))};
}

/** Splits a title into at most two lines that fit `maxChars`; the second line is shortened with an ellipsis. */
export function wrapTitle(text: string, maxChars: number): string[] {
  if (text.length <= maxChars) return [text];
  const words = text.split(/\s+/);
  let first = '';
  while (words.length && (first ? `${first} ${words[0]}` : words[0]).length <= maxChars) first = first ? `${first} ${words.shift()}` : words.shift()!;
  if (!first) first = words.shift()!;
  let rest = words.join(' ');
  if (!rest) return [first];
  if (rest.length > maxChars) rest = `${rest.slice(0, Math.max(1, maxChars - 1))}…`;
  return [first, rest];
}
