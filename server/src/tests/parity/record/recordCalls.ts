import { WORKER_COUNT } from "../constants/parity.ts";
import { copyDatabase } from "../rig/copyDatabase.ts";
import { settleAll } from "../run/settleAll.ts";
import type { TRecordingResult } from "../types.ts";
import { createRecordingTemplate } from "./createRecordingTemplate.ts";
import { readTestFiles } from "./readTestFiles.ts";
import { recordFile } from "./recordFile.ts";

type TRecordCallsOptions = { serverUrl: string; oracleTemplate: string; functions?: readonly string[] };

export const recordCalls = async ({ serverUrl, oracleTemplate, functions }: TRecordCallsOptions): Promise<TRecordingResult> => {
  const files = await readTestFiles(functions);
  const { name, triggerCount, drop } = await createRecordingTemplate({ serverUrl, oracleTemplate });
  const copies: { url: string; drop: () => Promise<void> }[] = [];
  const recorded: TRecordingResult[] = [];
  const queue = files.entries();

  const work = async (url: string) => {
    for (const [position, testFile] of queue) {
      const result = await recordFile({ ...testFile, url, triggerCount });
      recorded[position] = result;
    }
  };

  try {
    for (let count = 0; count < WORKER_COUNT; count++) {
      const copy = await copyDatabase({ serverUrl, template: name });
      copies.push(copy);
    }

    await settleAll(copies.map(({ url }) => work(url)));
  } finally {
    for (const copy of copies) {
      await copy.drop();
    }

    await drop();
  }

  return {
    states: new Map(recorded.flatMap(({ states }) => [...states])),
    calls: recorded.flatMap(({ calls }) => calls),
  };
};
