export const formatSection = ({ title, lines, count = lines.length }: { title: string; lines: readonly string[]; count?: number }) =>
  lines.length === 0 ? `${title}: none` : [`${title}: ${count}`, ...lines].join("\n");
