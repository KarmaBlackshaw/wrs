const INNER_PARENTHESES = /\([^()]*\)/g;
const END_OF_ASSIGNMENTS = /\b(?:from|where|returning)\b/i;

const withoutParentheses = (text: string): string => {
  const shorter = text.replace(INNER_PARENTHESES, " ");

  return shorter === text ? text : withoutParentheses(shorter);
};

export const isColumnWritten = ({ code, table, column }: { code: string; table: string; column: string }) => {
  const name = table.replace(".", "\\s*\\.\\s*");
  const hasInsert = new RegExp(`\\binsert\\s+into\\s+${name}\\b`, "i").test(code);
  const updates = code.matchAll(new RegExp(`\\bupdate\\s+(?:only\\s+)?${name}\\b[^;]*?\\bset\\b([^;]*)`, "gi"));
  const assignment = new RegExp(`(?:^|,)\\s*${column}\\s*=`, "i");

  const hasAssignment = [...updates].some(([, text = ""]) => {
    const [assignments = ""] = withoutParentheses(text).split(END_OF_ASSIGNMENTS, 1);

    return assignment.test(assignments);
  });

  return hasInsert || hasAssignment;
};
