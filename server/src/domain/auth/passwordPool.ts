import { Piscina } from "piscina";

export const passwordPool = new Piscina<object, unknown>({ minThreads: 1, maxThreads: 1, stricterFIFO: true });
