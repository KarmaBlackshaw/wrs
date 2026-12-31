import type { LightMyRequestResponse } from "fastify";

export const toCookies = ({ cookies }: Pick<LightMyRequestResponse, "cookies">) => Object.fromEntries(cookies.map(({ name, value }) => [name, value]));
