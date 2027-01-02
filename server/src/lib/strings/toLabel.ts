export const toLabel = (labels: Partial<Record<string, string>>, value: string) => labels[value] ?? value;
