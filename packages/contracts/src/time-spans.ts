import { minutesOfDay } from '@kvnann/gastroflow-domain';

interface Span {
  startTime: string;
  endTime: string;
}

function span(window: Span): [number, number] {
  const start = minutesOfDay(window.startTime);
  const end = minutesOfDay(window.endTime);
  return [start, end <= start ? end + 1440 : end];
}

// Windows touching end to start are fine. The day is treated as a circle so a window running past
// midnight also blocks the early hours of the same weekday, as the planning grid shows them.
export function timeSpansOverlap(windows: readonly Span[]): boolean {
  const spans = windows.map(span);
  return spans.some(([start, end], i) =>
    spans
      .slice(i + 1)
      .some(([otherStart, otherEnd]) =>
        [-1440, 0, 1440].some((shift) => start < otherEnd + shift && otherStart + shift < end),
      ),
  );
}
