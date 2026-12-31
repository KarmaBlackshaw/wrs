import { UUID_PATTERN } from "../constants/parity.ts";
import type { TIdLabels } from "./types.ts";

export const replaceNewIds = (text: string, labels: TIdLabels) =>
  text.replaceAll(UUID_PATTERN, (id) => {
    const label = labels.get(id);

    return label === undefined ? id : `<new ${label}>`;
  });
