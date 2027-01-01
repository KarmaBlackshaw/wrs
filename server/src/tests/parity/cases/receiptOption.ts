import { rpcContract } from "@wrs/contract/rpc/index";
import { OWNER_ID } from "../constants/employees.ts";
import type { TCasesByFunction, TJson, TJsonObject, TRaceCall } from "../types.ts";
import { AS_OWNER } from "./support/asOwner.ts";
import { SETUP_TIME } from "./support/setupTime.ts";

const toBusinessId = (n: number) => `00000000-0000-4000-a410-${String(n).padStart(12, "0")}`;
const toCategoryId = (n: number) => `00000000-0000-4000-a420-${String(n).padStart(12, "0")}`;
const toTagId = (n: number) => `00000000-0000-4000-a430-${String(n).padStart(12, "0")}`;
const toReceiptId = (n: number) => `00000000-0000-4000-a440-${String(n).padStart(12, "0")}`;
const toFileId = (n: number) => `00000000-0000-4000-a450-${String(n).padStart(12, "0")}`;

const toBusinessStatement = (n: number, name: string) =>
  `insert into public.receipt_businesses (id, created_at, updated_at, name)
    values ('${toBusinessId(n)}', '${SETUP_TIME}', '${SETUP_TIME}', '${name}')`;

const toCategoryStatement = (n: number, name: string, parent?: number) =>
  `insert into public.receipt_categories (id, created_at, updated_at, parent_id, name)
    values ('${toCategoryId(n)}', '${SETUP_TIME}', '${SETUP_TIME}', ${parent == null ? "null" : `'${toCategoryId(parent)}'`}, '${name}')`;

const toTagStatement = (n: number, name: string) =>
  `insert into public.receipt_tags (id, created_at, updated_at, name)
    values ('${toTagId(n)}', '${SETUP_TIME}', '${SETUP_TIME}', '${name}')`;

const toReceiptStatements = (n: number, { business, category, tags = [] }: { business?: number; category?: number; tags?: readonly number[] }) => [
  `insert into public.receipts (id, created_at, updated_at, file_id, business_id, category_id, merchant, receipt_date, total, created_by)
    values ('${toReceiptId(n)}', '${SETUP_TIME}', '${SETUP_TIME}', '${toFileId(n)}', ${business == null ? "null" : `'${toBusinessId(business)}'`}, ${
      category == null ? "null" : `'${toCategoryId(category)}'`
    }, 'Shop', '2026-01-02', 100, '${OWNER_ID}')`,
  ...tags.map((tag) => `insert into public.receipt_tag_links (receipt_id, tag_id) values ('${toReceiptId(n)}', '${toTagId(tag)}')`),
];

const USED_OPTIONS = [
  toBusinessStatement(1, "Depot"),
  toBusinessStatement(2, "Yard"),
  toBusinessStatement(3, "Empty shop"),
  toCategoryStatement(1, "Travel"),
  toCategoryStatement(2, "Bus", 1),
  toCategoryStatement(3, "Taxi", 1),
  toCategoryStatement(4, "Gifts"),
  toTagStatement(1, "Urgent"),
  toTagStatement(2, "Shared"),
  toTagStatement(3, "Unused"),
  ...toReceiptStatements(1, { business: 1, category: 1, tags: [1, 2] }),
  ...toReceiptStatements(2, { business: 1, category: 2, tags: [1] }),
  ...toReceiptStatements(3, { category: 2, tags: [1] }),
  ...toReceiptStatements(4, { business: 2, category: 3 }),
  ...toReceiptStatements(5, {}),
  ...toReceiptStatements(6, { business: 1, tags: [2] }),
];

const NO_OPTIONS = ["delete from public.receipt_businesses", "delete from public.receipt_categories", "delete from public.receipt_tags"];

const toOptionsInEveryList = (names: readonly string[]) => [
  toCategoryStatement(100, "Group"),
  ...names.flatMap((name, index) => [
    toBusinessStatement(index + 1, name),
    toTagStatement(index + 1, name),
    toCategoryStatement(index + 1, name),
    toCategoryStatement(index + 101, name, 100),
  ]),
];

const SIGN_NAMES = ["#1", "10", "9", "a b", "a-c", "A&W", "ab"];

const ONE_NAME_EVERYWHERE = [
  toBusinessStatement(1, "Same"),
  toTagStatement(1, "Same"),
  toCategoryStatement(1, "Same"),
  toCategoryStatement(2, "Other"),
  toCategoryStatement(3, "Same", 1),
  toCategoryStatement(4, "Same", 2),
  ...toReceiptStatements(1, { category: 3 }),
];

const UNKNOWN_NUMBER = 99;

const toCase = (name: string, args: TJsonObject, setup: readonly string[] = USED_OPTIONS) => ({ name, args, setup, ...AS_OWNER });

const toNameCases = ({ limit, setup }: { limit: number; setup: readonly string[] }) => {
  const toBodyCase = (name: string, body: TJson) => toCase(name, { body }, setup);
  const toNameCase = (name: string, sent: TJson) => toBodyCase(name, { name: sent });

  return [
    toNameCase("spaces around the name are removed", "  Depot  "),
    toNameCase("a no-break space around the name is removed", "\u00a0Depot\u00a0"),
    toNameCase("spaces inside the name stay", "Café  Uno"),
    toNameCase("a name without the accent is another name", "Cafe Uno"),
    toNameCase("a name at the limit with spaces around it", `  ${"a".repeat(limit)}  `),
    toNameCase("a name of emoji at the limit", "😀".repeat(limit)),
    toNameCase("a name of emoji over the limit", "😀".repeat(limit + 1)),
    toNameCase("a name over the limit", "a".repeat(limit + 1)),
    toNameCase("a used name in another letter case", "CAFÉ UNO"),
    toNameCase("a used name with spaces around it", "  café uno "),
    toNameCase("an empty name", ""),
    toNameCase("a name of only spaces", "   "),
    toNameCase("a name that is a number", 5),
    toNameCase("a null name", null),
    toBodyCase("no name", {}),
    toBodyCase("a body that is a text", "Depot"),
    toBodyCase("a body that is a list", ["Depot"]),
    toBodyCase("a null body", null),
  ];
};

const toCategoryCreateCase = (name: string, body: TJsonObject) => toCase(name, { body });

const toUpdateCase = (name: string, id: string | null, body: TJson) => toCase(name, { id, body });

const toUpdateCases = ({
  limit,
  usedId,
  usedName,
  unusedId,
  unknownId,
  takenName,
}: {
  limit: number;
  usedId: string;
  usedName: string;
  unusedId: string;
  unknownId: string;
  takenName: string;
}) => [
  toUpdateCase("a rename of an option with receipts", usedId, { name: "Renamed" }),
  toUpdateCase("a rename of an option without receipts", unusedId, { name: "Renamed" }),
  toUpdateCase("the same name", usedId, { name: usedName }),
  toUpdateCase("its own name in another letter case", usedId, { name: usedName.toUpperCase() }),
  toUpdateCase("spaces around the name are removed", usedId, { name: "  Renamed  " }),
  toUpdateCase("the exact name of another option", usedId, { name: takenName }),
  toUpdateCase("the name of another option in another letter case", usedId, { name: takenName.toUpperCase() }),
  toUpdateCase("a name of emoji at the limit", usedId, { name: "😀".repeat(limit) }),
  toUpdateCase("a name of emoji over the limit", usedId, { name: "😀".repeat(limit + 1) }),
  toUpdateCase("an empty name", usedId, { name: "" }),
  toUpdateCase("a name of only spaces", usedId, { name: "   " }),
  toUpdateCase("a name that is a number", usedId, { name: 5 }),
  toUpdateCase("a null name", usedId, { name: null }),
  toUpdateCase("no name", usedId, {}),
  toUpdateCase("a body that is a text", usedId, "Renamed"),
  toUpdateCase("an unknown id with a good name", unknownId, { name: "Renamed" }),
  toUpdateCase("a null id with a good name", null, { name: "Renamed" }),
];

const toRaceCall = (fn: string, args: TJsonObject): TRaceCall => ({ fn, args, ...AS_OWNER });

const toCreateRaceCall = (fn: string, name: string, parent?: number) =>
  toRaceCall(fn, { body: parent == null ? { name } : { name, parentId: toCategoryId(parent) } });

const toUpdateRaceCall = (fn: string, id: string, name: TJson) => toRaceCall(fn, { id, body: { name } });

const toDeleteRaceCall = (fn: string, id: string) => toRaceCall(fn, { id });

const toBadUpdateRace = (fn: string, id: string) => ({
  name: "an unknown id with a bad name on new connections",
  first: toUpdateRaceCall(fn, id, 5),
  second: toUpdateRaceCall(fn, id, 5),
});

export const receiptOptionCases: TCasesByFunction = {
  list_receipt_options: {
    ...rpcContract.list_receipt_options,
    races: [],
    cases: [
      toCase("receipts are counted in every list", {}),
      toCase("seeded options without receipts", {}, []),
      toCase("nothing exists", {}, NO_OPTIONS),
      toCase("names in mixed case and with accents", {}, toOptionsInEveryList(["Zed", "apple", "Éclair", "eclair", "Banana"])),
      toCase("the letter case is removed before sorting", {}, toOptionsInEveryList(["\uff41pple", "Apple"])),
      toCase(
        "names with digits, spaces and signs",
        {},
        [...SIGN_NAMES].reverse().map((name, index) => toBusinessStatement(index + 1, name))
      ),
      toCase("one name in every list", {}, ONE_NAME_EVERYWHERE),
    ],
  },
  create_receipt_business: {
    ...rpcContract.create_receipt_business,
    cases: [
      ...toNameCases({ limit: 100, setup: [toBusinessStatement(1, "Café Uno")] }),
      toCase("a name that another group uses", { body: { name: "Meals" } }, []),
    ],
    races: [
      {
        name: "two people create the same name",
        first: toCreateRaceCall("create_receipt_business", "Same"),
        second: toCreateRaceCall("create_receipt_business", " sAME "),
      },
      {
        name: "a name is created while its owner is deleted",
        setup: USED_OPTIONS,
        first: toDeleteRaceCall("delete_receipt_business", toBusinessId(3)),
        second: toCreateRaceCall("create_receipt_business", "Empty shop"),
      },
      {
        name: "a name is created while its owner is renamed",
        setup: USED_OPTIONS,
        first: toUpdateRaceCall("update_receipt_business", toBusinessId(3), "New name"),
        second: toCreateRaceCall("create_receipt_business", "Empty shop"),
      },
    ],
  },
  update_receipt_business: {
    ...rpcContract.update_receipt_business,
    cases: toUpdateCases({
      limit: 100,
      usedId: toBusinessId(1),
      usedName: "Depot",
      unusedId: toBusinessId(3),
      unknownId: toBusinessId(UNKNOWN_NUMBER),
      takenName: "Yard",
    }),
    races: [
      {
        name: "two options are renamed to the same name",
        setup: USED_OPTIONS,
        first: toUpdateRaceCall("update_receipt_business", toBusinessId(1), "Same"),
        second: toUpdateRaceCall("update_receipt_business", toBusinessId(2), "sAME"),
      },
      {
        name: "the option is deleted, then renamed",
        setup: USED_OPTIONS,
        first: toDeleteRaceCall("delete_receipt_business", toBusinessId(3)),
        second: toUpdateRaceCall("update_receipt_business", toBusinessId(3), "Renamed"),
      },
      toBadUpdateRace("update_receipt_business", toBusinessId(UNKNOWN_NUMBER)),
    ],
  },
  delete_receipt_business: {
    ...rpcContract.delete_receipt_business,
    cases: [
      toCase("a business without receipts while others have some", { id: toBusinessId(3) }),
      toCase("a business with receipts", { id: toBusinessId(1) }),
      toCase("a business with one receipt", { id: toBusinessId(2) }),
      toCase("an unknown id", { id: toBusinessId(UNKNOWN_NUMBER) }),
      toCase("a null id", { id: null }),
    ],
    races: [
      {
        name: "the option is renamed, then deleted",
        setup: USED_OPTIONS,
        first: toUpdateRaceCall("update_receipt_business", toBusinessId(3), "Renamed"),
        second: toDeleteRaceCall("delete_receipt_business", toBusinessId(3)),
      },
      {
        name: "the business is deleted twice",
        setup: USED_OPTIONS,
        first: toDeleteRaceCall("delete_receipt_business", toBusinessId(3)),
        second: toDeleteRaceCall("delete_receipt_business", toBusinessId(3)),
      },
    ],
  },
  create_receipt_category: {
    ...rpcContract.create_receipt_category,
    cases: [
      toCategoryCreateCase("a subcategory", { parentId: toCategoryId(1), name: "Train" }),
      ...toNameCases({ limit: 100, setup: [toCategoryStatement(1, "Café Uno")] }),
      toCategoryCreateCase("parent null", { parentId: null, name: "Fees" }),
      toCategoryCreateCase("a parent id in capitals", { parentId: toCategoryId(1).toUpperCase(), name: "Train" }),
      toCategoryCreateCase("an unknown parent", { parentId: toCategoryId(UNKNOWN_NUMBER), name: "Train" }),
      toCategoryCreateCase("a subcategory as the parent", { parentId: toCategoryId(2), name: "Train" }),
      toCategoryCreateCase("an unknown parent and a bad name", { parentId: toCategoryId(UNKNOWN_NUMBER), name: 5 }),
      toCategoryCreateCase("a subcategory as the parent and no name", { parentId: toCategoryId(2) }),
      toCategoryCreateCase("an unknown parent and a used name", { parentId: toCategoryId(UNKNOWN_NUMBER), name: "Travel" }),
      toCategoryCreateCase("a parent that is not a uuid and a bad name", { parentId: "x", name: 5 }),
      toCategoryCreateCase("a parent that is an empty text", { parentId: "", name: "Train" }),
      toCategoryCreateCase("a parent that is a number", { parentId: 5, name: "Train" }),
      toCategoryCreateCase("a parent that is a list", { parentId: [toCategoryId(1)], name: "Train" }),
      toCategoryCreateCase("a good parent and a bad name", { parentId: toCategoryId(1), name: 5 }),
      toCategoryCreateCase("a used name under the same parent in another case", { parentId: toCategoryId(1), name: "BUS" }),
      toCategoryCreateCase("a used name under another parent", { parentId: toCategoryId(4), name: "Bus" }),
      toCategoryCreateCase("a top-level name used by a subcategory", { name: "Bus" }),
      toCategoryCreateCase("a subcategory with the name of its parent", { parentId: toCategoryId(1), name: "Travel" }),
      toCategoryCreateCase("a used top-level name with parent null", { parentId: null, name: "travel" }),
    ],
    races: [
      {
        name: "two people create the same top-level name",
        first: toCreateRaceCall("create_receipt_category", "Same"),
        second: toCreateRaceCall("create_receipt_category", " sAME "),
      },
      {
        name: "two people create the same name under one parent",
        setup: USED_OPTIONS,
        first: toCreateRaceCall("create_receipt_category", "Same", 1),
        second: toCreateRaceCall("create_receipt_category", " sAME ", 1),
      },
      {
        name: "the same name under two parents",
        setup: USED_OPTIONS,
        first: toCreateRaceCall("create_receipt_category", "Same", 1),
        second: toCreateRaceCall("create_receipt_category", "Same", 4),
      },
      {
        name: "a name is created while its owner is deleted",
        setup: USED_OPTIONS,
        first: toDeleteRaceCall("delete_receipt_category", toCategoryId(4)),
        second: toCreateRaceCall("create_receipt_category", "Gifts"),
      },
      {
        name: "the parent is deleted, then a subcategory is created",
        setup: USED_OPTIONS,
        first: toDeleteRaceCall("delete_receipt_category", toCategoryId(1)),
        second: toCreateRaceCall("create_receipt_category", "Train", 1),
      },
    ],
  },
  update_receipt_category: {
    ...rpcContract.update_receipt_category,
    cases: [
      ...toUpdateCases({
        limit: 100,
        usedId: toCategoryId(1),
        usedName: "Travel",
        unusedId: toCategoryId(4),
        unknownId: toCategoryId(UNKNOWN_NUMBER),
        takenName: "Gifts",
      }),
      toUpdateCase("a rename of a subcategory", toCategoryId(2), { name: "Renamed" }),
      toUpdateCase("a subcategory with the name of its sibling", toCategoryId(2), { name: "TAXI" }),
      toUpdateCase("a subcategory with the name of a top-level category", toCategoryId(2), { name: "Gifts" }),
      toUpdateCase("a top-level category with the name of its own subcategory", toCategoryId(1), { name: "Bus" }),
    ],
    races: [
      {
        name: "two options are renamed to the same name",
        setup: USED_OPTIONS,
        first: toUpdateRaceCall("update_receipt_category", toCategoryId(1), "Same"),
        second: toUpdateRaceCall("update_receipt_category", toCategoryId(4), "sAME"),
      },
      {
        name: "the option is deleted, then renamed",
        setup: USED_OPTIONS,
        first: toDeleteRaceCall("delete_receipt_category", toCategoryId(1)),
        second: toUpdateRaceCall("update_receipt_category", toCategoryId(1), "Renamed"),
      },
      {
        name: "the parent is deleted, then its subcategory is renamed",
        setup: USED_OPTIONS,
        first: toDeleteRaceCall("delete_receipt_category", toCategoryId(1)),
        second: toUpdateRaceCall("update_receipt_category", toCategoryId(2), "Renamed"),
      },
      toBadUpdateRace("update_receipt_category", toCategoryId(UNKNOWN_NUMBER)),
    ],
  },
  delete_receipt_category: {
    ...rpcContract.delete_receipt_category,
    cases: [
      toCase("a top-level category with subcategories and receipts on each level", { id: toCategoryId(1) }),
      toCase("one subcategory", { id: toCategoryId(2) }),
      toCase("a category without receipts", { id: toCategoryId(4) }),
      toCase("an unknown id", { id: toCategoryId(UNKNOWN_NUMBER) }),
      toCase("a null id", { id: null }),
    ],
    races: [
      {
        name: "the option is renamed, then deleted",
        setup: USED_OPTIONS,
        first: toUpdateRaceCall("update_receipt_category", toCategoryId(1), "Renamed"),
        second: toDeleteRaceCall("delete_receipt_category", toCategoryId(1)),
      },
      {
        name: "the category is deleted twice",
        setup: USED_OPTIONS,
        first: toDeleteRaceCall("delete_receipt_category", toCategoryId(1)),
        second: toDeleteRaceCall("delete_receipt_category", toCategoryId(1)),
      },
      {
        name: "a subcategory is created, then the parent is deleted",
        setup: USED_OPTIONS,
        first: toCreateRaceCall("create_receipt_category", "Cards", 4),
        second: toDeleteRaceCall("delete_receipt_category", toCategoryId(4)),
      },
    ],
  },
  create_receipt_tag: {
    ...rpcContract.create_receipt_tag,
    cases: [
      ...toNameCases({ limit: 50, setup: [toTagStatement(1, "Café Uno")] }),
      toCase("a name that another group uses", { body: { name: "Main refilling station" } }, []),
    ],
    races: [
      {
        name: "two people create the same name",
        first: toCreateRaceCall("create_receipt_tag", "Same"),
        second: toCreateRaceCall("create_receipt_tag", " sAME "),
      },
      {
        name: "a name is created while its owner is deleted",
        setup: USED_OPTIONS,
        first: toDeleteRaceCall("delete_receipt_tag", toTagId(3)),
        second: toCreateRaceCall("create_receipt_tag", "Unused"),
      },
    ],
  },
  update_receipt_tag: {
    ...rpcContract.update_receipt_tag,
    cases: toUpdateCases({
      limit: 50,
      usedId: toTagId(1),
      usedName: "Urgent",
      unusedId: toTagId(3),
      unknownId: toTagId(UNKNOWN_NUMBER),
      takenName: "Shared",
    }),
    races: [
      {
        name: "two options are renamed to the same name",
        setup: USED_OPTIONS,
        first: toUpdateRaceCall("update_receipt_tag", toTagId(1), "Same"),
        second: toUpdateRaceCall("update_receipt_tag", toTagId(2), "sAME"),
      },
      {
        name: "the option is deleted, then renamed",
        setup: USED_OPTIONS,
        first: toDeleteRaceCall("delete_receipt_tag", toTagId(1)),
        second: toUpdateRaceCall("update_receipt_tag", toTagId(1), "Renamed"),
      },
      toBadUpdateRace("update_receipt_tag", toTagId(UNKNOWN_NUMBER)),
    ],
  },
  delete_receipt_tag: {
    ...rpcContract.delete_receipt_tag,
    cases: [
      toCase("a tag on three receipts", { id: toTagId(1) }),
      toCase("a tag without receipts", { id: toTagId(3) }),
      toCase("an unknown id", { id: toTagId(UNKNOWN_NUMBER) }),
      toCase("a null id", { id: null }),
    ],
    races: [
      {
        name: "the option is renamed, then deleted",
        setup: USED_OPTIONS,
        first: toUpdateRaceCall("update_receipt_tag", toTagId(1), "Renamed"),
        second: toDeleteRaceCall("delete_receipt_tag", toTagId(1)),
      },
      {
        name: "the tag is deleted twice",
        setup: USED_OPTIONS,
        first: toDeleteRaceCall("delete_receipt_tag", toTagId(1)),
        second: toDeleteRaceCall("delete_receipt_tag", toTagId(1)),
      },
    ],
  },
};
