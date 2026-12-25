/**
 * The frame's own part of the lock. The browser does most of it: the frame is sandboxed, and its policy names no address.
 * Here is what a policy doesn't cover, and the check that all of it is in force.
 */

/** Doors to the outside, by where they are found. Whatever the page itself needs is kept elsewhere before they go. */
const DOORS: [where: object, names: string][] = [
  [
    globalThis,
    `BroadcastChannel EventSource FontFace RTCPeerConnection SharedWorker WebSocket WebSocketStream WebTransport Worker
    XMLHttpRequest caches clientInformation cookieStore fetch fetchLater indexedDB localStorage navigation navigator
    open sessionStorage webkitRTCPeerConnection`,
  ],
  // Some of these work on a server of the browser's maker, such as a voice that reads a text out.
  [
    globalThis,
    `Notification PaymentRequest PresentationRequest SpeechRecognition SpeechSynthesisUtterance speechSynthesis
    webkitSpeechRecognition`,
  ],
  // Browsers connect to some elements before anybody clicks on them, and no policy covers that. So nobody can make one.
  [globalThis, "Audio DOMParser Image Option XSLTProcessor"],
  [
    document,
    "adoptNode createElement createElementNS execCommand implementation importNode open write writeln",
  ],
  [Document, "parseHTML parseHTMLUnsafe"],
  [
    document.documentElement,
    "attachShadow cloneNode innerHTML insertAdjacentHTML outerHTML setHTML setHTMLUnsafe",
  ],
  [Range.prototype, "createContextualFragment"],
  [ShadowRoot.prototype, "innerHTML setHTML setHTMLUnsafe"],
];

/** Take a property away from an object and from everything that it inherits from. */
function takeAway(where: object, name: string): boolean {
  let owner: object | null = where;
  while (owner !== null) {
    Reflect.deleteProperty(owner, name);
    owner = Object.getPrototypeOf(owner);
  }
  return !(name in where);
}

/** Shut all doors for good. Gives back what this browser keeps open. */
export function switchOff(): string[] {
  // A `meta` could be turned into one that loads another page. A policy stays in force without its element.
  for (const meta of document.querySelectorAll("meta")) meta.remove();
  return DOORS.flatMap(([where, names]) =>
    names.split(/\s+/).filter((name) => !takeAway(where, name)),
  );
}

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
