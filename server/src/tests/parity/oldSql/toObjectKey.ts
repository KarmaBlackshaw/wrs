import type { TOldObject } from "../types.ts";

export const toObjectKey = ({ kind, name }: TOldObject) => `${kind} ${name}`;
