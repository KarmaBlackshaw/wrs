import type { TJson, TWrittenCase } from "../../types.ts";

type TFileNameOptions = { toCase: (name: string, originalName: TJson) => TWrittenCase };

export const toFileNameCases = ({ toCase }: TFileNameOptions) => [
  toCase("name is empty", ""),
  toCase("name is only spaces", "   "),
  toCase("name with spaces around it keeps them", "  counter.png  "),
  toCase("name of 255 characters", "a".repeat(255)),
  toCase("name of 256 characters is cut to 255", "a".repeat(256)),
  toCase("name of 256 emoji is cut by characters, not by UTF-16 units", "😀".repeat(256)),
  toCase("name is null", null),
  toCase("name is a number", 5),
];
