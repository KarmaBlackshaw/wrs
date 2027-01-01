import { once } from "node:events";
import { createServer } from "node:http";
import { inspect } from "node:util";
import { afterAll, afterEach, beforeAll, describe, expect, onTestFinished, test, vi } from "vitest";
import { RECEIPT_PROMPT as OLD_PROMPT, RECEIPT_SCHEMA as OLD_SCHEMA } from "../../../../../../supabase/functions/scan-receipt/prompt.ts";
import { RECEIPT_PROMPT, RECEIPT_SCHEMA } from "../../../../constants/receipt.ts";
import { createReceiptReader } from "../../../../domain/receipt/createReceiptReader.ts";
import { startFakeGemini, type TFakeAnswer } from "../../../unit/support/startFakeGemini.ts";
import { toFakeAnswer } from "../../../unit/support/toFakeAnswer.ts";
import { toGeminiPayload } from "../../../unit/support/toGeminiPayload.ts";

const KEY = "test-key-not-real";

const MODEL = "gemini-test";

const LIMIT_MS = 300;

const IMAGE = Buffer.from([0xff, 0xd8, 0xff, 0x00, 0x01]);

const FIELDS = { merchant: "Shop", date: "2026-03-10", total: 1, tax: null };

const toExpectedBody = () =>
  JSON.stringify({
    contents: [{ parts: [{ text: OLD_PROMPT }, { inline_data: { mime_type: "image/webp", data: IMAGE.toString("base64") } }] }],
    generationConfig: { responseFormat: { text: { mimeType: "APPLICATION_JSON", schema: OLD_SCHEMA } } },
  });

let fake: Awaited<ReturnType<typeof startFakeGemini>>;

const read = ({ signal = new AbortController().signal, baseUrl = fake.baseUrl, timeoutMs = 5_000, apiKey = KEY } = {}) =>
  createReceiptReader({ apiKey, model: MODEL, baseUrl, timeoutMs })({ image: IMAGE, mime: "image/webp", signal });

const readFailure = async (answer: Promise<unknown>) => {
  try {
    await answer;
  } catch (error) {
    expect(inspect(error, { depth: 10, showHidden: true })).not.toContain(KEY);

    return error;
  }

  throw new Error("The reader did not fail.");
};

beforeAll(async () => {
  fake = await startFakeGemini();
});

afterAll(async () => {
  await fake.close();
});

afterEach(() => {
  fake.reset();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the request", () => {
  test("has the prompt and schema of the Edge Function", () => {
    expect(RECEIPT_PROMPT).toBe(OLD_PROMPT);
    expect(RECEIPT_SCHEMA).toEqual(OLD_SCHEMA);
  });

  test("goes to Google with the given model, the same body and a limit of 40 seconds", async () => {
    const send = vi.fn<typeof fetch>(async () => new Response(toGeminiPayload(JSON.stringify(FIELDS))));
    vi.stubGlobal("fetch", send);
    const limit = vi.spyOn(AbortSignal, "timeout");
    const reader = createReceiptReader({ apiKey: KEY, model: "gemini-4-hydrogen" });

    await reader({ image: IMAGE, mime: "image/webp", signal: new AbortController().signal });

    expect(limit).toHaveBeenCalledWith(40_000);

    expect(send.mock.calls).toEqual([
      [
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-4-hydrogen:generateContent",
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": KEY },
          redirect: "error",
          signal: expect.any(AbortSignal),
          body: toExpectedBody(),
        },
      ],
    ]);
  });

  test("keeps the key in its header only", async () => {
    fake.answerWith(toFakeAnswer(toGeminiPayload(JSON.stringify(FIELDS))));

    await read();

    const [request] = fake.requests;
    expect(request?.method).toBe("POST");
    expect(request?.url).toBe(`/v1beta/models/${MODEL}:generateContent`);
    expect(request?.headers["x-goog-api-key"]).toBe(KEY);
    expect(request?.body).toBe(toExpectedBody());
  });
});

describe("the answer", () => {
  test.each([
    { name: "plain JSON", text: JSON.stringify(FIELDS) },
    { name: "JSON in a code fence", text: `\`\`\`json\n${JSON.stringify(FIELDS)}\n\`\`\`` },
  ])("reads $name", async ({ text }) => {
    fake.answerWith(toFakeAnswer(toGeminiPayload(text)));

    const answer = await read();

    expect(answer).toEqual(FIELDS);
  });

  test("joins the parts of the first candidate", async () => {
    const payload = { candidates: [{ content: { parts: [{ text: '{"total":' }, { other: 1 }, { text: "5}" }] } }, { content: { parts: [{ text: "x" }] } }] };
    fake.answerWith(toFakeAnswer(JSON.stringify(payload)));

    const answer = await read();

    expect(answer).toEqual({ total: 5 });
  });

  test.each([
    { name: "no candidates", body: "{}" },
    { name: "an empty list of candidates", body: '{"candidates":[]}' },
    { name: "no parts", body: '{"candidates":[{"content":{}}]}' },
    { name: "text that is not JSON", body: toGeminiPayload("I cannot read this.") },
  ])("gives null for $name", async ({ body }) => {
    fake.answerWith(toFakeAnswer(body));

    const answer = await read();

    expect(answer).toBeNull();
  });
});

describe("failures", () => {
  test.each([
    { status: 429, code: "RESOURCE_EXHAUSTED" },
    { status: 500, code: "INTERNAL" },
  ])("a $status keeps only the status and $code", async ({ status, code }) => {
    fake.answerWith(toFakeAnswer(JSON.stringify({ error: { status: code, message: `bad key ${KEY}` } }), status));

    const failure = await readFailure(read());

    expect(failure).toMatchObject({ failure: { status, reason: code } });
  });

  test.each([
    { name: "a body that repeats the key", body: `API key not valid: ${KEY}` },
    { name: "a status that holds the key", body: JSON.stringify({ error: { status: KEY } }) },
    { name: "a status with other characters", body: JSON.stringify({ error: { status: "BAD REQUEST" } }) },
  ])("a 400 with $name gives no reason", async ({ body }) => {
    fake.answerWith(toFakeAnswer(body, 400));

    const failure = await readFailure(read());

    expect(failure).toHaveProperty("failure", { status: 400, reason: undefined });
  });

  test("broken JSON fails by its name only", async () => {
    fake.answerWith(toFakeAnswer(`{"candidates": ${KEY}`));

    const failure = await readFailure(read());

    expect(failure).toMatchObject({ failure: { status: 200, reason: "SyntaxError" } });
  });

  test("a closed connection fails with the cause code", async () => {
    fake.answerWith((response) => {
      response.destroy();
    });

    const failure = await readFailure(read());

    expect(failure).toMatchObject({ failure: { reason: "UND_ERR_SOCKET" } });
  });

  test.each<{ name: string; answer: TFakeAnswer }>([
    { name: "no answer", answer: () => {} },
    {
      name: "headers and half a body",
      answer: (response) => {
        response.writeHead(200, { "content-type": "application/json" });
        response.write('{"candidates":');
      },
    },
    {
      name: "the headers of an error and half a body",
      answer: (response) => {
        response.writeHead(500);
        response.write('{"error":');
      },
    },
  ])("$name stops at the limit", async ({ answer }) => {
    fake.answerWith(answer);

    const failure = await readFailure(read({ timeoutMs: LIMIT_MS }));

    expect(failure).toMatchObject({ failure: { reason: "TimeoutError" } });
    await vi.waitFor(() => expect(fake.readAbandonedCount()).toBe(1));
  });

  test("the caller's abort closes the connection before the limit", async () => {
    const controller = new AbortController();
    const answer = readFailure(read({ signal: controller.signal, timeoutMs: 40_000 }));
    await vi.waitFor(() => expect(fake.requests).toHaveLength(1));

    controller.abort();
    const failure = await answer;

    expect(failure).toMatchObject({ failure: { reason: "AbortError" } });
    await vi.waitFor(() => expect(fake.readAbandonedCount()).toBe(1));
  });

  test("an aborted caller sends nothing", async () => {
    await readFailure(read({ signal: AbortSignal.abort() }));

    expect(fake.requests).toEqual([]);
  });

  test("a redirect is not followed", async () => {
    const other = await startFakeGemini();
    onTestFinished(() => other.close());
    other.answerWith(toFakeAnswer(toGeminiPayload(JSON.stringify(FIELDS))));

    fake.answerWith((response) => {
      response.writeHead(307, { location: `${other.baseUrl}/elsewhere` }).end();
    });

    await readFailure(read());

    expect(other.requests).toEqual([]);
  });

  test("a key that cannot be a header is not repeated in the failure", async () => {
    const failure = await readFailure(read({ apiKey: `${KEY}\n${KEY}` }));

    expect(failure).toMatchObject({ failure: { reason: "TypeError" } });
  });

  test("nothing listening fails with ECONNREFUSED", async () => {
    const holder = createServer();
    holder.listen(0, "127.0.0.1");
    await once(holder, "listening");
    const address = holder.address();
    holder.close();
    await once(holder, "close");
    const port = typeof address === "object" ? address?.port : undefined;

    const failure = await readFailure(read({ baseUrl: `http://127.0.0.1:${port}` }));

    expect(failure).toMatchObject({ failure: { reason: "ECONNREFUSED" } });
  });
});
