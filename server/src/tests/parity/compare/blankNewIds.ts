const LABEL_PATTERN = /<new [0-9a-f]{16}>/g;

export const blankNewIds = (text: string) => text.replaceAll(LABEL_PATTERN, "<new>");
