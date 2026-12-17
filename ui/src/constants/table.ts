import type { TTableColumn } from "@/types";

export const TABLE_ACTIONS_KEY = "actions";
export const TABLE_ACTIONS_COLUMN: TTableColumn = { key: TABLE_ACTIONS_KEY, label: "", align: "right" };
export const TABLE_CELL_PASSTHROUGH_CLASS = "pointer-events-none z-10 [&_:is(a,button,input,select,textarea)]:pointer-events-auto";
