import type { TCtx } from "../../lib/context/makeCtx.ts";

export const canSeeAllTrips = ({ can }: Pick<TCtx, "can">) => can("trips.view", "trips.dispatch");
