import { TypeOverrides } from "pg";
import { parse } from "postgres-array";
import { toSafeNumber } from "./toSafeNumber.ts";

const INT8 = 20;
const INT8_ARRAY = 1016;
const NUMERIC = 1700;
const NUMERIC_ARRAY = 1231;
const DATE = 1082;
const DATE_ARRAY = 1182;

export const typeOverrides = new TypeOverrides();

typeOverrides.setTypeParser(INT8, toSafeNumber);
typeOverrides.setTypeParser(NUMERIC, toSafeNumber);
typeOverrides.setTypeParser(DATE, (text) => text);
typeOverrides.setTypeParser(INT8_ARRAY, (text) => parse(text, toSafeNumber));
typeOverrides.setTypeParser(NUMERIC_ARRAY, (text) => parse(text, toSafeNumber));
typeOverrides.setTypeParser(DATE_ARRAY, (text) => parse(text));
