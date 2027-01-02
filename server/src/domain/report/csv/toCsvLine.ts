import { quoteCsv } from "./quoteCsv.ts";

export const toCsvLine = (cells: string[]) => `${cells.map(quoteCsv).join(",")}\r\n`;
