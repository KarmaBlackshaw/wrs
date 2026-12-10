import type { Expect, PlaywrightTestArgs, PlaywrightTestOptions, PlaywrightWorkerArgs, PlaywrightWorkerOptions, TestType } from "@playwright/test";

export type TFixtureFile<TBody> = { status: number; body: TBody; headers?: Record<string, string>; capturedAt?: string };

export type TQaApi = {
  problems: string[];
  mock(
    method: string,
    pattern: string | RegExp,
    response: string | { fixture?: string; status?: number; body?: unknown; transform?: (body: unknown) => unknown }
  ): void;
  fixture<TBody = unknown>(name: string): TBody;
  calls(method: string, pattern: string | RegExp): { method: string; path: string; body: unknown }[];
};

export type TQaGuard = {
  expect(spec: { kind: "pageerror" | "console" | "requestfailed" | "http"; status?: number; url?: RegExp; text?: RegExp }): void;
};

export type TQaShot = (name: string, options?: { baseline?: boolean; fullPage?: boolean }) => Promise<string>;

export type TQaFixtures = { qaApi: TQaApi; qaGuard: TQaGuard; qaShot: TQaShot };

type TBaseTest = TestType<PlaywrightTestArgs & PlaywrightTestOptions, PlaywrightWorkerArgs & PlaywrightWorkerOptions>;

export function extendQa(
  base: TBaseTest,
  options: {
    expect: Expect;
    api: { match: RegExp; fixturesDir: string; capture?: boolean };
    runId?: string;
    outDir?: string;
    viewport?: { width: number; height: number };
  }
): TestType<PlaywrightTestArgs & PlaywrightTestOptions & TQaFixtures, PlaywrightWorkerArgs & PlaywrightWorkerOptions>;

export function readFixture<TBody = unknown>(dir: string, name: string): TFixtureFile<TBody> | undefined;

export function writeFixture(dir: string, name: string, data: TFixtureFile<unknown>): void;

export function scrubJson(value: unknown): unknown;
