import { RESULT_SCHEMA_PATH } from "../constants/parity.ts";
import type { TCompareResult, TDifference } from "../types.ts";

type TCompareAnswersOptions<T> = {
  first: T;
  observeAgain: () => Promise<T>;
  compare: (old: T) => Promise<TCompareResult>;
};

const RESPONSE_PREFIX = "response";
const LIST_ORDER_SUFFIX = "(list order)";
const MAX_REPLAYS = 500;

const isListOrder = ({ path }: TDifference) => path.startsWith(RESPONSE_PREFIX) && path.endsWith(LIST_ORDER_SUFFIX);

const canOrderExplain = (differences: readonly TDifference[]) =>
  differences.some(isListOrder) && differences.every((difference) => isListOrder(difference) || difference.path === RESULT_SCHEMA_PATH);

// Old lists sort by time, then id. A new row with the same time as another lands by its random id, so the old SQL has more than one right answer.
export const compareAnswers = async <T>({ first, observeAgain, compare }: TCompareAnswersOptions<T>): Promise<TCompareResult & { orderNotes: string[] }> => {
  const compared = await compare(first);

  if (!canOrderExplain(compared.differences)) {
    return { ...compared, orderNotes: [] };
  }

  for (let count = 1; count <= MAX_REPLAYS; count += 1) {
    const old = await observeAgain();
    const { differences, notes } = await compare(old);

    if (differences.length === 0) {
      return { differences, notes, orderNotes: [`the old SQL gives more than one order here (${count} ${count === 1 ? "replay" : "replays"})`] };
    }
  }

  return { ...compared, orderNotes: [] };
};
