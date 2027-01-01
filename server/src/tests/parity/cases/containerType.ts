import { rpcContract } from "@wrs/contract/rpc/index";
import type { TCasesByFunction, TJson, TJsonObject, TRaceCall } from "../types.ts";
import { AS_OWNER } from "./support/asOwner.ts";
import { DELETE_SLIM_TYPE } from "./support/deleteSlimType.ts";
import { STAFF_ACTORS } from "./support/staffActors.ts";

const CLEAR_TYPES = "delete from public.container_types";

const toTypeStatement = (code: "round" | "slim", amount: number) =>
  `insert into public.container_types (code, deliverable, deposit_amount) values ('${code}', ${code === "round"}, ${amount})`;

const toListCase = (name: string, setup: readonly string[] = [], actor = AS_OWNER) => ({ name, args: {}, setup, ...actor });

const toUpdateCase = (name: string, args: TJsonObject, setup: readonly string[] = []) => ({ name, args, setup, ...AS_OWNER });

const toRoundCase = (name: string, body: TJson) => toUpdateCase(name, { code: "round", body });

const toAmountCase = (name: string, depositAmount: TJson) => toRoundCase(name, { depositAmount });

const toCodeCase = (name: string, code: TJson, body: TJson = { depositAmount: 100 }) => toUpdateCase(name, { code, body });

const toUpdateCall = (code: string, depositAmount: number): TRaceCall => ({
  fn: "update_container_type",
  args: { code, body: { depositAmount } },
  ...AS_OWNER,
});

const CREATE_ROUND_PRODUCT: TRaceCall = {
  fn: "create_product",
  args: { body: { name: "Raced refill", kind: "refill", containerType: "round", price: 3000 } },
  now: "2026-06-15T04:00:00.000Z",
  ...AS_OWNER,
};

export const containerTypeCases: TCasesByFunction = {
  list_container_types: {
    ...rpcContract.list_container_types,
    races: [],
    cases: [
      toListCase("the seed rows"),
      toListCase("rows inserted slim then round come back round first", [CLEAR_TYPES, toTypeStatement("slim", 150), toTypeStatement("round", 200)]),
      toListCase("one row", [CLEAR_TYPES, toTypeStatement("slim", 150)]),
      toListCase("no rows gives an empty list", [CLEAR_TYPES]),
      toListCase("a changed deposit is listed", ["update public.container_types set deposit_amount = 12345 where code = 'round'"]),
      ...STAFF_ACTORS.map(({ role, actor }) => toListCase(`a ${role} may list`, [], actor)),
    ],
  },
  update_container_type: {
    ...rpcContract.update_container_type,
    cases: [
      toCodeCase("the round deposit changes", "round"),
      toCodeCase("the slim deposit changes", "slim"),
      toCodeCase("a null code names the code field", null),
      toCodeCase("an unknown code names the code field", "tiny"),
      toCodeCase("a number as the code names the code field", 5),
      toCodeCase("a code in capitals is refused", "ROUND"),
      toCodeCase("a code with a leading space is refused", " round"),
      toCodeCase("a bad code with a bad body names the code field", "tiny", { depositAmount: "x" }),
      toRoundCase("a list as the body", []),
      toRoundCase("a text as the body", "100"),
      toRoundCase("a null body", null),
      toRoundCase("an empty body", {}),
      toAmountCase("a fraction is refused", 1.5),
      toAmountCase("a text amount is refused", "100"),
      toAmountCase("the highest amount", 2_147_483_647),
      toAmountCase("one above the highest amount", 2_147_483_648),
      toAmountCase("the lowest amount", -2_147_483_648),
      toAmountCase("one below the lowest amount", -2_147_483_649),
      toUpdateCase("a deleted row answers not found", { code: "slim", body: { depositAmount: 100 } }, [DELETE_SLIM_TYPE]),
      toUpdateCase("a bad body answers before a deleted row", { code: "slim", body: { depositAmount: "x" } }, [DELETE_SLIM_TYPE]),
      toUpdateCase("the same amount again", { code: "round", body: { depositAmount: 20_000 } }, [
        "update public.container_types set deposit_amount = 20000 where code = 'round'",
      ]),
    ],
    races: [
      { name: "the same code twice", first: toUpdateCall("round", 111), second: toUpdateCall("round", 222) },
      { name: "the other code does not wait", first: toUpdateCall("round", 111), second: toUpdateCall("slim", 222) },
      { name: "the deposit changes before a product of that type is created", first: toUpdateCall("round", 111), second: CREATE_ROUND_PRODUCT },
      { name: "a product of that type is created before the deposit changes", first: CREATE_ROUND_PRODUCT, second: toUpdateCall("round", 111) },
    ],
  },
};
