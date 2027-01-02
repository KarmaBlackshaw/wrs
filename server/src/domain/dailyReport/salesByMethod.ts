import { sumOfMethod, type TMethodColumns } from "./sumOfMethod.ts";
import { sumsByMethod } from "./sumsByMethod.ts";

export const salesByMethod = (columns: TMethodColumns) => [...sumsByMethod(columns), sumOfMethod(columns, "credit").as("credit")];
