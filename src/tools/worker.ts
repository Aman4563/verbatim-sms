/** Runs one tool away from the main program, so that `guarded` can stop it. */
import { parentPort, workerData } from "node:worker_threads";
import { type Tool, type ToolInput, threw } from "../core/tool.ts";

const { module, id } = workerData as { module: string; id: string };
const { tools } = (await import(module)) as { tools: Tool[] };
const tool = tools.find((item) => item.id === id);
if (tool === undefined) throw new Error(`no tool is called "${id}"`);
if (parentPort === null) throw new Error("this file only runs as a worker");

const port = parentPort;
port.on("message", async (input: ToolInput) => {
  try {
    port.postMessage({ reading: await tool.read(input) });
  } catch (error) {
    port.postMessage({ failed: threw(error) });
  }
});
port.postMessage("ready");
