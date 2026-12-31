import Fastify from "fastify";
import { describe, expect, onTestFinished, test } from "vitest";
import { DomainError } from "../../../../lib/errors/domainError.ts";
import { handleError } from "../../../../lib/errors/handleError.ts";

const ERROR_LEVEL = '"level":50';

describe("handleError", () => {
  test.each([
    { thrown: new DomainError({ statusCode: 501, code: "rpc.not_ported", message: "This is not available yet." }), statusCode: 501, errorLines: 0 },
    { thrown: new DomainError({ statusCode: 503, code: "internal", message: "The server is busy. Try again." }), statusCode: 503, errorLines: 0 },
    { thrown: new Error("Connection terminated unexpectedly"), statusCode: 500, errorLines: 1 },
  ])("logs $errorLines errors for a $statusCode from $thrown.name: $thrown.message", async ({ thrown, statusCode, errorLines }) => {
    const lines: string[] = [];
    const app = Fastify({ logger: { stream: { write: (line) => void lines.push(line) } } });
    onTestFinished(() => app.close());
    app.setErrorHandler(handleError);
    app.get("/fail", () => Promise.reject(thrown));

    const response = await app.inject({ method: "GET", url: "/fail" });

    expect(response.statusCode).toBe(statusCode);
    expect(lines.filter((line) => line.includes(ERROR_LEVEL))).toHaveLength(errorLines);
  });
});
