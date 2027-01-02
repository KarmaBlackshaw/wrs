import { SETUP_TIME } from "./setupTime.ts";
import { toStockProductId } from "./toStockProductId.ts";
import { toTripId } from "./toTripId.ts";
import { toTripStatement, type TTripSetup } from "./toTripStatement.ts";

type TTripLineSetup = { product: number; loaded: number; returnedFull?: number; returnedEmpty?: number };
type TTripWithLinesSetup = Omit<TTripSetup, "loadedAt"> & { loadedAt?: string; lines?: readonly TTripLineSetup[] };

export const toTripStatements = ({ status = "open", loadedAt = SETUP_TIME, lines = [], ...trip }: TTripWithLinesSetup) => [
  toTripStatement({ ...trip, status, loadedAt }),
  ...lines.map(
    ({ product, loaded, returnedFull, returnedEmpty }) =>
      `insert into public.trip_lines (trip_id, product_id, loaded, returned_full, returned_empty)
        values ('${toTripId(trip.n)}', '${toStockProductId(product)}', ${loaded}, ${returnedFull ?? "null"}, ${returnedEmpty ?? "null"})`
  ),
];
