export const FIRST_INSTANT_OF_TODAY_IN_MANILA = new Date("2026-06-14T16:00:00.000Z");

export const AGING_EDGES = [
  { days: 0, createdAt: "2026-06-14T16:00:00.000Z", manilaDay: "2026-06-15", bucket: "current", amount: 101 },
  { days: 6, createdAt: "2026-06-08T16:00:00.000Z", manilaDay: "2026-06-09", bucket: "current", amount: 103 },
  { days: 7, createdAt: "2026-06-08T15:59:59.999Z", manilaDay: "2026-06-08", bucket: "7", amount: 107 },
  { days: 14, createdAt: "2026-05-31T16:00:00.000Z", manilaDay: "2026-06-01", bucket: "7", amount: 109 },
  { days: 15, createdAt: "2026-05-31T15:59:59.999Z", manilaDay: "2026-05-31", bucket: "15", amount: 113 },
  { days: 29, createdAt: "2026-05-16T16:00:00.000Z", manilaDay: "2026-05-17", bucket: "15", amount: 127 },
  { days: 30, createdAt: "2026-05-16T15:59:59.999Z", manilaDay: "2026-05-16", bucket: "30+", amount: 131 },
] as const;
