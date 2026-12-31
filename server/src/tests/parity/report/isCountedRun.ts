import type { TCaseRun, TCaseSource } from "../types.ts";

const COUNTED_SOURCES: readonly TCaseSource[] = ["recorded", "written"];

export const isCountedRun = ({ parityCase }: TCaseRun) => COUNTED_SOURCES.includes(parityCase.source);
