/**
 * The outer page. It takes two things from the frame, that it is ready and how high it is, and nothing else. Otherwise
 * a message could leave through this page.
 */
const frame = document.querySelector("iframe") as HTMLIFrameElement;
const LOWEST = 200;
const HIGHEST = 9000;

addEventListener("message", ({ source, data }: MessageEvent<unknown>) => {
  // The frame has no origin that could be checked, so what counts is which window it is.
  if (source !== frame.contentWindow) return;
  if (data === "ready") document.documentElement.dataset.ready = "yes";
  else if (Number.isInteger(data) && Number(data) >= LOWEST && Number(data) <= HIGHEST)
    frame.style.height = `${data}px`;
});
