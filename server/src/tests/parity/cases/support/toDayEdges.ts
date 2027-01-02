const DAY_MS = 24 * 60 * 60 * 1000;

export const toDayEdges = (date: string) => {
  const start = new Date(`${date}T00:00:00.000+08:00`).getTime();

  return [start - 1, start, start + DAY_MS - 1, start + DAY_MS].map((at) => new Date(at).toISOString());
};
