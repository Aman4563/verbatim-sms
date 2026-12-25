/**
 * The frame's own part of the lock. The browser does the rest: the frame is sandboxed, and its policy allows nothing but
 * its own script and style. This file looks whether that is so, and takes away what a policy doesn't cover.
 */

/** The policy allows no code but ours. So even an empty function that is made from a text must be refused. */
function hasPolicy(): boolean {
  try {
    new Function("");
    return false;
  } catch {
    return true;
  }
}

/**
 * Why the frame isn't locked, or null. A host or a proxy could drop a part of the lock, and then this page must take no
 * message at all.
 */
export function missingLock(): string | null {
  if (self.origin !== "null") return "the frame isn't cut off from its page";
  return hasPolicy() ? null : "the frame has no policy";
}

/** Functions that open a connection or a door to one. The tools don't have them anyway: they run without a document. */
const DOORS: [owner: object, names: string[]][] = [
  [
    globalThis,
    `BroadcastChannel EventSource FontFace RTCPeerConnection SharedWorker WebSocket WebSocketStream WebTransport Worker
    XMLHttpRequest fetch fetchLater open webkitRTCPeerConnection`.split(/\s+/),
  ],
  [Navigator.prototype, ["sendBeacon", "serviceWorker"]],
];

/** Take them away for good. Whatever the page itself still needs must be kept before this runs. */
export function switchOff(): void {
  for (const [owner, names] of DOORS) {
    for (const name of names) Reflect.deleteProperty(owner, name);
  }
}
