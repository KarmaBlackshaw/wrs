export const toPtoAllowance = ({ fullDays, hireDate, year }: { fullDays: number; hireDate: string; year: number }) => {
  const hireYear = Number(hireDate.slice(0, 4));
  const hireMonth = Number(hireDate.slice(5, 7));
  const monthsInHireYear = hireYear === year ? 13 - hireMonth : 0;
  const months = hireYear < year ? 12 : monthsInHireYear;

  return Math.floor((fullDays * months) / 12);
};
