import { z } from "zod";
import { pageOf } from "../common.ts";
import { drawerCloseBodySchema, drawerCurrentSchema, drawerOpenBodySchema, drawerSessionListQuerySchema, drawerSessionSchema } from "../drawer.ts";
import { noArgsSchema, objectBody, queryArgs } from "./args.ts";

export const drawerRpc = {
  open_drawer: { args: z.strictObject({ body: objectBody(drawerOpenBodySchema) }), result: drawerSessionSchema },
  close_drawer: { args: z.strictObject({ body: objectBody(drawerCloseBodySchema) }), result: drawerSessionSchema },
  get_current_drawer: { args: noArgsSchema, result: drawerCurrentSchema },
  list_drawer_sessions: { args: queryArgs(drawerSessionListQuerySchema), result: pageOf(drawerSessionSchema) },
};
