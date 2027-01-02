import { toCustomerStatement } from "./toCustomerStatement.ts";
import { toStationStockStatement } from "./toStationStockStatement.ts";
import { toStockProductId } from "./toStockProductId.ts";
import { toStockProductStatement } from "./toStockProductStatement.ts";
import { SETUP_TIME } from "./setupTime.ts";

const TABLES = [
  "shortages",
  "delivery_lines",
  "deliveries",
  "trip_lines",
  "trips",
  "deposit_entries",
  "payments",
  "container_movements",
  "expenses",
  "drawer_sessions",
];

const toPrice = (n: number, amount: number) =>
  `insert into public.prices (product_id, amount, effective_from) values ('${toStockProductId(n)}', ${amount}, '${SETUP_TIME}')`;

export const TRIP_SHELF = [
  ...TABLES.map((table) => `delete from public.${table}`),
  toCustomerStatement({ n: 1, firstName: "  ana  maria ", lastName: " de la  Cruz " }),
  toCustomerStatement({ n: 2, firstName: "Ñora", lastName: "Zed" }),
  toStockProductStatement({ n: 1, name: "Round water", containerType: "round" }),
  toStockProductStatement({ n: 2, name: "Slim water", containerType: "slim" }),
  toStockProductStatement({ n: 3, name: "ice" }),
  toStockProductStatement({ n: 4, name: "Ñandu bottle", containerType: "round" }),
  toStockProductStatement({ n: 5, name: "Old water", containerType: "round", isActive: false }),
  toStockProductStatement({ n: 6, name: "alpha", containerType: "round" }),
  toStockProductStatement({ n: 7, name: "alpha", containerType: "round" }),
  toPrice(1, 3000),
  toPrice(2, 2500),
  toPrice(3, 1700),
  toPrice(4, 901),
  toStationStockStatement({ n: 1, qty: 5 }),
  toStationStockStatement({ n: 2, qty: 3, isFull: false }),
  toStationStockStatement({ n: 3, containerType: "slim", qty: 4 }),
  toStationStockStatement({ n: 4, containerType: "slim", qty: 2, isFull: false }),
];
