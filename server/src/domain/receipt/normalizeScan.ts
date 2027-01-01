import { isRecord } from "../../lib/validation/isRecord.ts";

const MAX_CENTAVOS = 2_147_483_647;
const MIN_DATE = "2000-01-01";
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const readMerchant = (value: unknown) => {
  if (typeof value !== "string") {
    return null;
  }

  const merchant = value.trim().slice(0, 255);

  return merchant === "" ? null : merchant;
};

const readDate = (value: unknown, today: string) => {
  if (typeof value !== "string" || !DATE_PATTERN.test(value)) {
    return null;
  }

  const parsed = new Date(`${value}T00:00:00Z`);

  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    return null;
  }

  return value >= MIN_DATE && value <= today ? value : null;
};

const readCentavos = (value: unknown) => {
  const pesos = typeof value === "string" ? Number(value.replace(/[^\d.-]/g, "")) : value;

  if (typeof pesos !== "number" || !Number.isFinite(pesos)) {
    return null;
  }

  const centavos = Math.round(pesos * 100);

  return centavos >= 0 && centavos <= MAX_CENTAVOS ? centavos : null;
};

export const normalizeScan = (raw: unknown, today: string) => {
  const source = isRecord(raw) ? raw : {};
  const total = readCentavos(source.total);
  const tax = readCentavos(source.tax);
  const hasTotal = total != null && total > 0;

  return {
    merchant: readMerchant(source.merchant),
    date: readDate(source.date, today),
    total: hasTotal ? total : null,
    tax: hasTotal && tax != null && tax <= total ? tax : null,
  };
};
