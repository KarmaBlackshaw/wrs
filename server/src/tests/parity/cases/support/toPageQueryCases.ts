import type { TJson, TWrittenCase } from "../../types.ts";
import { AS_OWNER } from "./asOwner.ts";

export const toPageQueryCases = ({ numberSearch }: { numberSearch: number }): TWrittenCase[] => {
  const toCase = (name: string, query: TJson) => ({ name, args: { query }, ...AS_OWNER });

  return [
    { name: "no query", args: {}, ...AS_OWNER },
    toCase("null query", null),
    toCase("a text as the query means no filters", "page"),
    toCase("a list as the query means no filters", ["page"]),
    toCase("empty page, pageSize and q use the defaults", { page: "", pageSize: "", q: "" }),
    toCase("null page, pageSize and q use the defaults", { page: null, pageSize: null, q: null }),
    toCase("page 2 sent as text", { page: "2", pageSize: 2 }),
    toCase("page 1.5 is refused", { page: 1.5 }),
    toCase("page 0 is refused", { page: 0 }),
    toCase("page 2147483648 is refused", { page: 2147483648 }),
    toCase("pageSize 100 is allowed", { pageSize: 100 }),
    toCase("pageSize 101 is refused", { pageSize: 101 }),
    toCase("a page past the end keeps the total", { page: 99 }),
    toCase("q as a number is searched as text", { q: numberSearch }),
    toCase("q of 100 characters and spaces around it", { q: `  ${"a".repeat(100)}  ` }),
    toCase("q of 101 characters is refused", { q: "a".repeat(101) }),
    toCase("q of 60 emoji is allowed", { q: "😀".repeat(60) }),
  ];
};
