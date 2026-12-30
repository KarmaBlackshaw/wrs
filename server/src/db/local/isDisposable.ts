import { DISPOSABLE_MARKER } from "./disposableMarker.ts";

export type TMarkRow = { mark: string | null };

// A null name asks about the database the connection is on.
export const MARK_QUERY = "select shobj_description(oid, 'pg_database') as mark from pg_database where datname = coalesce($1, current_database())";

export const isDisposable = (row: TMarkRow) => row.mark === DISPOSABLE_MARKER;
