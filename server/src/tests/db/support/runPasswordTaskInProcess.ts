import type { TPasswordTask } from "../../../domain/auth/runPasswordTask.ts";
import { checkPasswordTask } from "../../../domain/auth/worker/checkPasswordTask.ts";
import { hashPasswordTask } from "../../../domain/auth/worker/hashPasswordTask.ts";

export const runPasswordTask = async (task: TPasswordTask) => (task.name === "checkPasswordTask" ? checkPasswordTask(task) : hashPasswordTask(task));
