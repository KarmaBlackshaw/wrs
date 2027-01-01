import { rpcContract } from "@wrs/contract/rpc/index";
import type { TCasesByFunction, TJson, TJsonObject, TRaceCall } from "../types.ts";
import { AS_OWNER } from "./support/asOwner.ts";
import { CLEAR_PURCHASING } from "./support/clearPurchasing.ts";
import { toPageQueryCases } from "./support/toPageQueryCases.ts";
import { toRaceCall } from "./support/toRaceCall.ts";
import { toSearchCases } from "./support/toSearchCases.ts";
import { toSupplierId } from "./support/toSupplierId.ts";
import { toSupplierStatement } from "./support/toSupplierStatement.ts";

const EMOJI = "\u{1f600}";
const UNKNOWN_SUPPLIER_ID = toSupplierId(999);

const toCase = (name: string, args: TJsonObject, setup: readonly string[]) => ({ name, args, setup, ...AS_OWNER });

const LIST_ROWS = [
  ...CLEAR_PURCHASING,
  toSupplierStatement({ n: 1, name: "Bravo Water", contactName: "Ana Reyes", phone: "0917", email: "ana@bravo.test", terms: "Net 30" }),
  toSupplierStatement({ n: 2, name: "alpha Parts" }),
  toSupplierStatement({ n: 3, name: "Ábaco Supply", contactName: "Jun" }),
  toSupplierStatement({ n: 4, name: "Zed Closed", contactName: "Reyes", isActive: false }),
  toSupplierStatement({ n: 5, name: "aardvark closed", isActive: false }),
  toSupplierStatement({ n: 6, name: "Echo Trading" }),
];

const toListCase = (name: string, query: TJson, setup: readonly string[] = LIST_ROWS) => toCase(name, { query }, setup);

const SEARCH_ROWS = [
  ...CLEAR_PURCHASING,
  toSupplierStatement({ n: 1, name: "Niño Trading" }),
  toSupplierStatement({ n: 2, name: "100% Pure" }),
  toSupplierStatement({ n: 3, name: "Under_score" }),
  toSupplierStatement({ n: 4, name: "Back\\slash" }),
  toSupplierStatement({ n: 5, name: "Plain", contactName: "Lorna" }),
];

const LIST_CASES = [
  ...toPageQueryCases({ numberSearch: 100 }).map((written) => ({ ...written, setup: LIST_ROWS })),
  ...toSearchCases({ setup: SEARCH_ROWS }),
  toListCase("the active suppliers in name order", {}),
  toListCase("no suppliers", {}, CLEAR_PURCHASING),
  toListCase("inactive suppliers included", { includeInactive: "yes" }),
  toListCase("inactive suppliers left out on request", { includeInactive: "no" }),
  toListCase("an empty includeInactive", { includeInactive: "" }),
  toListCase("a null includeInactive", { includeInactive: null }),
  toListCase("includeInactive in capitals", { includeInactive: "YES" }),
  toListCase("a boolean as includeInactive", { includeInactive: true }),
  toListCase("search by name without a contact", { q: "alpha parts" }),
  toListCase("search by contact", { q: "reyes" }),
  toListCase("search by contact with inactive suppliers", { q: "reyes", includeInactive: "yes" }),
  toListCase("search across name and contact", { q: "water ana" }),
  toListCase("a bad includeInactive and q", { includeInactive: "maybe", q: "a".repeat(101) }),
  toListCase("a bad page and includeInactive", { page: 0, includeInactive: "maybe" }),
  toListCase("a bad pageSize and includeInactive", { pageSize: 0, includeInactive: "maybe" }),
  toListCase("a second page with inactive suppliers", { page: 2, pageSize: 4, includeInactive: "yes" }),
  toListCase("a filtered page keeps the filtered total", { q: "a", page: 2, pageSize: 2 }),
];

const OPTION_CASES = [
  toCase("the active suppliers as options", {}, LIST_ROWS),
  toCase("options without suppliers", {}, CLEAR_PURCHASING),
  toCase("options when every supplier is inactive", {}, [...CLEAR_PURCHASING, toSupplierStatement({ n: 1, isActive: false })]),
  toCase("options with accents and capitals", {}, SEARCH_ROWS),
  toCase("the options of the seeded suppliers", {}, []),
];

const FULL = { contactName: "Rhea", phone: "0917", email: "rhea@aqua.test", terms: "Net 30" };

const EXISTING = [
  ...CLEAR_PURCHASING,
  toSupplierStatement({ n: 1, name: "Aqua Parts", contactName: "Rhea", phone: "0917", email: "rhea@aqua.test", terms: "Net 30" }),
  toSupplierStatement({ n: 2, name: "Filter Works" }),
  toSupplierStatement({ n: 3, name: "Closed Plastics", isActive: false }),
];

const toCreateCase = (name: string, body: TJson) => toCase(name, { body }, EXISTING);

const toFieldCreate = (name: string, changes: TJsonObject) => toCreateCase(name, { name: "New Supplier", ...FULL, ...changes });

const toEmailOfLength = (filler: string, length: number) => `a@${filler.repeat(length - 2)}`;

const TEXT_FIELDS: readonly { field: string; max: number; toValue: (filler: string, length: number) => string }[] = [
  { field: "name", max: 255, toValue: (filler, length) => filler.repeat(length) },
  { field: "contactName", max: 255, toValue: (filler, length) => filler.repeat(length) },
  { field: "phone", max: 32, toValue: (filler, length) => filler.repeat(length) },
  { field: "email", max: 255, toValue: toEmailOfLength },
  { field: "terms", max: 255, toValue: (filler, length) => filler.repeat(length) },
];

const toTextValues = ({ field, max, toValue }: (typeof TEXT_FIELDS)[number]) => [
  { label: `a null ${field}`, value: null },
  { label: `a blank ${field}`, value: " \u3000\u00a0 " },
  { label: `a ${field} at the limit`, value: toValue("x", max) },
  { label: `a ${field} one over the limit`, value: toValue("x", max + 1) },
  { label: `a ${field} of emoji at the limit`, value: toValue(EMOJI, max) },
  { label: `a ${field} with spaces around it`, value: `\u00a0 ${toValue("y", 5)} \ufeff` },
  { label: `a number as ${field}`, value: 5 },
];

const toWithout = (body: TJsonObject, field: string) => Object.fromEntries(Object.entries(body).filter(([key]) => key !== field));

const BAD_EMAILS: readonly { label: string; email: string }[] = [
  { label: "without an at sign", email: "nope.test" },
  { label: "with two at signs", email: "a@b@c" },
  { label: "with two at signs together", email: "a@@c" },
  { label: "without a local part", email: "@aqua.test" },
  { label: "without a domain", email: "rhea@" },
  { label: "with an inner space", email: "rh ea@aqua.test" },
  { label: "with an inner tab", email: "rhea@aqua\t.test" },
  { label: "with an inner non-breaking space", email: "rhea@aqua\u00a0.test" },
  { label: "with an inner ideographic space", email: "rhea@aqua\u3000.test" },
  { label: "without a dot", email: "rhea@aqua" },
];

const CREATE_CASES = [
  toFieldCreate("a supplier with every field", {}),
  toCreateCase("a supplier with only a name", { name: "New Supplier" }),
  ...["name", "contactName", "phone", "email", "terms"].map((field) =>
    toCreateCase(`a supplier without ${field}`, toWithout({ name: "New Supplier", ...FULL }, field))
  ),
  ...TEXT_FIELDS.flatMap((text) => toTextValues(text).map(({ label, value }) => toFieldCreate(label, { [text.field]: value }))),
  ...BAD_EMAILS.map(({ label, email }) => toFieldCreate(`an email ${label}`, { email })),
  toFieldCreate("an inactive supplier", { active: false }),
  toFieldCreate("an explicitly active supplier", { active: true }),
  toFieldCreate("a null active", { active: null }),
  toFieldCreate("a text as active", { active: "yes" }),
  toFieldCreate("a number as active", { active: 0 }),
  toFieldCreate("a bad name and contactName", { name: "", contactName: 5 }),
  toFieldCreate("a bad contactName and phone", { contactName: 5, phone: 5 }),
  toFieldCreate("a bad phone and email", { phone: 5, email: "nope" }),
  toFieldCreate("a bad email and terms", { email: "nope", terms: 5 }),
  toFieldCreate("a bad terms and active", { terms: 5, active: "yes" }),
  toCreateCase("a duplicate name", { name: "Aqua Parts" }),
  toCreateCase("a duplicate name in another case", { name: "aQuA pArTs" }),
  toCreateCase("a duplicate name with spaces around it", { name: "  Aqua Parts  " }),
  toCreateCase("the name of an inactive supplier", { name: "closed plastics" }),
  toCreateCase("a duplicate name with a bad email", { name: "Aqua Parts", email: "nope" }),
  toCreateCase("a null body", null),
  toCreateCase("a list as the body", []),
  toCreateCase("a text as the body", "Aqua"),
];

const toUpdateCase = (name: string, body: TJson, id: TJson = toSupplierId(1)) => toCase(name, { id, body }, EXISTING);

const UPDATE_CASES = [
  toUpdateCase("every field changed", {
    name: "Aqua Pro",
    contactName: "Liza",
    phone: "0999",
    email: "liza@aqua.test",
    terms: "Net 15",
    active: false,
  }),
  toUpdateCase("an empty body", {}),
  ...["contactName", "phone", "email", "terms"].flatMap((field) => [
    toUpdateCase(`a cleared ${field}`, { [field]: null }),
    toUpdateCase(`a blanked ${field}`, { [field]: "   " }),
  ]),
  ...TEXT_FIELDS.flatMap((text) =>
    toTextValues(text)
      .filter(({ value }) => value !== null)
      .map(({ label, value }) => toUpdateCase(label, { [text.field]: value }))
  ),
  toUpdateCase("only a new phone", { phone: "0999" }),
  toUpdateCase("only a new name", { name: "Aqua Pro" }),
  toUpdateCase("a null name", { name: null }),
  toUpdateCase("a bad email", { email: "a@@c" }),
  toUpdateCase("a deactivation", { active: false }),
  toUpdateCase("a reactivation", { active: true }, toSupplierId(3)),
  toUpdateCase("an edit of an inactive supplier", { terms: "Cash" }, toSupplierId(3)),
  toUpdateCase("a null active", { active: null }),
  toUpdateCase("a text as active", { active: "no" }),
  toUpdateCase("a bad name and active", { name: "", active: "no" }),
  toUpdateCase("the own name in another case", { name: "AQUA PARTS" }),
  toUpdateCase("the name of another supplier", { name: "Filter Works" }),
  toUpdateCase("the name of another supplier in another case", { name: "filter works" }),
  toUpdateCase("the name of another supplier with spaces", { name: "  Filter Works " }),
  toUpdateCase("the name of an inactive supplier", { name: "Closed Plastics" }),
  toUpdateCase("an unknown supplier", { phone: "1" }, UNKNOWN_SUPPLIER_ID),
  toUpdateCase("an unknown supplier with a bad body", { phone: 1 }, UNKNOWN_SUPPLIER_ID),
  toUpdateCase("an unknown supplier with a taken name", { name: "Filter Works" }, UNKNOWN_SUPPLIER_ID),
  toUpdateCase("an unknown supplier in capitals", { phone: "1" }, UNKNOWN_SUPPLIER_ID.toUpperCase()),
  toUpdateCase("a known supplier in capitals", { phone: "1" }, toSupplierId(1).toUpperCase()),
  toUpdateCase("a null id", { phone: "1" }, null),
  toUpdateCase("an update with a null body", null),
  toUpdateCase("an update with a list as the body", []),
  toUpdateCase("a null body for an unknown supplier", null, UNKNOWN_SUPPLIER_ID),
];

const toCreateCall = (body: TJsonObject) => toRaceCall("create_supplier", { body });

const toUpdateCall = (body: TJsonObject, n = 1) => toRaceCall("update_supplier", { id: toSupplierId(n), body });

const toRace = (name: string, first: TRaceCall, second: TRaceCall) => ({ name, setup: EXISTING, first, second });

export const supplierCases: TCasesByFunction = {
  list_suppliers: {
    ...rpcContract.list_suppliers,
    cases: LIST_CASES,
    races: [],
  },
  list_supplier_options: {
    ...rpcContract.list_supplier_options,
    cases: OPTION_CASES,
    races: [],
  },
  create_supplier: {
    ...rpcContract.create_supplier,
    cases: CREATE_CASES,
    races: [
      toRace("two creates with one name", toCreateCall({ name: "Same Name" }), toCreateCall({ name: "same name", phone: "1" })),
      toRace("two creates with two names", toCreateCall({ name: "First Name" }), toCreateCall({ name: "Second Name" })),
      toRace("a rename and then a create with that name", toUpdateCall({ name: "Same Name" }), toCreateCall({ name: "same name" })),
      toRace("a create and then a rename to that name", toCreateCall({ name: "Same Name" }), toUpdateCall({ name: "same name" })),
    ],
  },
  update_supplier: {
    ...rpcContract.update_supplier,
    cases: UPDATE_CASES,
    races: [
      toRace("a rename and then a new phone", toUpdateCall({ name: "Aqua Pro" }), toUpdateCall({ phone: "0999" })),
      toRace("two edits of one supplier", toUpdateCall({ terms: "Cash", active: false }), toUpdateCall({ terms: "Net 7" })),
      toRace("two suppliers renamed to one name", toUpdateCall({ name: "Same Name" }), toUpdateCall({ name: "same name" }, 2)),
      toRace("another supplier does not wait", toUpdateCall({ phone: "1" }), toUpdateCall({ phone: "2" }, 2)),
    ],
  },
};
