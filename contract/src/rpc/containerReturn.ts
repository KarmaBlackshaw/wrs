import { z } from "zod";
import { containerReturnBodySchema, containerReturnQuoteSchema } from "../container.ts";
import { objectBody } from "./args.ts";

const quoted = { args: z.strictObject({ body: objectBody(containerReturnBodySchema) }), result: containerReturnQuoteSchema };

export const containerReturnRpc = {
  quote_container_return: quoted,
  commit_container_return: quoted,
};
