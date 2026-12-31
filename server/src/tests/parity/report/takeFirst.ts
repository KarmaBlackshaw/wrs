const MAX_LINES = 5;

export const takeFirst = ({ lines, noun }: { lines: readonly string[]; noun: string }) =>
  lines.length <= MAX_LINES ? lines : [...lines.slice(0, MAX_LINES), `  ${MAX_LINES} of ${lines.length} ${noun} shown`];
