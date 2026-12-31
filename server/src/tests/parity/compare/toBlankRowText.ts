import type { TRowDiff } from "../types.ts";
import { blankNewIds } from "./blankNewIds.ts";
import { toCanonicalText } from "./toCanonicalText.ts";

export const toBlankRowText = ({ key, before, after }: TRowDiff) => toCanonicalText([key, before, after], blankNewIds);
