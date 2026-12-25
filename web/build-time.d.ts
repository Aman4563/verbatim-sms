/** What `web/build.ts` puts in while it packs the scripts of the page. */

/** False only in a page that a test builds without this part of the lock, to see that its attacks are real. */
declare const SWITCH_OFF: boolean;
/** False only in such a page too. Otherwise the frame looks whether it is locked before it takes a message. */
declare const SELF_CHECK: boolean;

/** Given by the start of a worker to the code of its tool, for one call. */
declare function offer(tool: import("../src/core/tool.ts").Tool): void;

declare module "virtual:tools" {
  /** In the order of the page. */
  const tools: import("./frame/workers.ts").PackedTool[];
  export default tools;
}

declare module "virtual:samples" {
  const samples: import("./frame/view.ts").Sample[];
  export default samples;
}

declare module "virtual:labels" {
  /** Who has checked the right answers of our messages, in one sentence. */
  const labels: string;
  export default labels;
}
