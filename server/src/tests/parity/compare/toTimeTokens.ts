import { toMicroseconds } from "../time/toMicroseconds.ts";

type TTimeTokens = { groups: readonly (readonly string[])[]; secondsBefore?: number };

export const toTimeTokens = ({ groups, secondsBefore = 0 }: TTimeTokens): ReadonlyMap<number, string> => {
  const suffix = secondsBefore === 0 ? "" : ` - ${secondsBefore} s`;

  const exactTimes = groups.flatMap((group, index) =>
    group.map((text) => {
      const time = toMicroseconds(text);

      if (time === undefined) {
        throw new Error(`Not a transaction time: "${text}"`);
      }

      return { time: time - secondsBefore * 1_000_000, token: `<transaction time${index === 0 ? "" : ` ${index + 1}`}${suffix}>` };
    })
  );

  const roundedTimes = exactTimes.flatMap(({ time, token }) => [
    { time: Math.floor(time / 1000) * 1000, token },
    { time: Math.floor((time + 500) / 1000) * 1000, token },
  ]);

  const tokens = new Map<number, string>();

  for (const { time, token } of [...exactTimes, ...roundedTimes]) {
    if (!tokens.has(time)) {
      tokens.set(time, token);
    }
  }

  return tokens;
};
