import { TIMESTAMP_PATTERN } from "../constants/parity.ts";
import { toMicroseconds } from "../time/toMicroseconds.ts";

type TReplaceTimestamps = { text: string; tokens: ReadonlyMap<number, string> };

export const replaceTimestamps = ({ text, tokens }: TReplaceTimestamps) =>
  text.replaceAll(TIMESTAMP_PATTERN, (timestamp: string, separator: string, fraction: string | undefined, offset: string) => {
    const time = toMicroseconds(timestamp);
    const token = time === undefined ? undefined : tokens.get(time);

    if (token === undefined) {
      return timestamp;
    }

    // Postgres drops trailing zeros of a time with a numeric offset, so its number of digits changes from run to run.
    const digits = offset === "Z" ? (fraction?.replaceAll(/\d/g, "s") ?? "") : "";

    return token.replace(">", ` as date${separator}time${digits}${offset}>`);
  });
