type TDepositAccount = { depositWaived: boolean; depositOnFile: number; heldByType: Record<string, number> };

type TDepositLinesOptions = {
  customer: TDepositAccount;
  containerTypes: readonly { code: string; depositAmount: number }[];
  borrowedByType: ReadonlyMap<string, number>;
};

export const toDepositLines = ({ customer, containerTypes, borrowedByType }: TDepositLinesOptions) => {
  const heldByType = new Map(Object.entries(customer.heldByType));
  let onFile = customer.depositOnFile;

  return containerTypes.flatMap(({ code, depositAmount }) => {
    const qtyAfter = Math.max(0, (heldByType.get(code) ?? 0) + (borrowedByType.get(code) ?? 0));
    const required = customer.depositWaived ? 0 : qtyAfter * depositAmount;
    const amount = Math.max(0, required - onFile);
    onFile = Math.max(0, onFile - required);

    if (amount === 0) {
      return [];
    }

    if (depositAmount === 0) {
      throw new RangeError(`Container type ${code} has no deposit amount to divide by.`);
    }

    return [{ containerType: code, qty: Math.ceil(amount / depositAmount), amount }];
  });
};
