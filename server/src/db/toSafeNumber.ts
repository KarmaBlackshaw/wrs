export const toSafeNumber = (text: string) => {
  const value = Number(text);

  if (!Number.isFinite(value) || Math.abs(value) > Number.MAX_SAFE_INTEGER) {
    throw new RangeError("The database value does not fit in a safe number.");
  }

  return value;
};
