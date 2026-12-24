/** Runs one tool away from the main program, so that `guarded` can stop it. */
import { parentPort, workerData } from "node:worker_threads";
import { failedReading, readOrFail, type Tool, type ToolInput, threw } from "../core/tool.ts";

const { module, id } = workerData as { module: string; id: string };
const { tools } = (await import(module)) as { tools: Tool[] };
const tool = tools.find((item) => item.id === id);
if (tool === undefined) throw new Error(`no tool is called "${id}"`);
if (parentPort === null) throw new Error("this file only runs as a worker");

await tool.load?.();

const port = parentPort;
port.on("message", async (input: ToolInput) => {
  const reading = await readOrFail(tool, input);
  try {
    port.postMessage(reading);
  } catch (error) {
    // Something in the reading can't be sent, such as a function.
    port.postMessage(failedReading(tool, threw(error)));
  }
});
port.postMessage("ready");
