export const toDeductionRoom = ({ gross, capPct }: { gross: number; capPct: string }) => {
  const [whole = "0", fraction = ""] = capPct.split(".");
  const scale = 10n ** BigInt(fraction.length);
  const product = BigInt(gross) * BigInt(`${whole}${fraction}`);

  return product > 0n ? Number(product / (100n * scale)) : 0;
};
