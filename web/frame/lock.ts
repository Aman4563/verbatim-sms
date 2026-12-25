/**
 * The frame's own part of the lock. The browser does most of it: the frame is sandboxed, and its policy names no address.
 * Here is what a policy doesn't cover, and the check that all of it is in force.
 */

type Door = [where: object, names: string];

/** Doors to the outside, by where they are found. Whatever the page itself needs is kept elsewhere before they go. */
const DOORS: Door[] = [
  // `history` is among them because Firefox and WebKit let a frame send the whole tab back, even out of a sandbox. The site
  // that the visitor came from could see how far.
  [
    globalThis,
    `BroadcastChannel EventSource FontFace RTCPeerConnection SharedWorker WebSocket WebSocketStream WebTransport Worker
    XMLHttpRequest caches clientInformation cookieStore fetch fetchLater history indexedDB localStorage navigation
    navigator open sessionStorage webkitRTCPeerConnection`,
  ],
  // Some of these work on a server of the browser's maker, such as a voice that reads a text out.
  [
    globalThis,
    `Notification PaymentRequest PresentationRequest SpeechRecognition SpeechSynthesisUtterance speechSynthesis
    webkitSpeechRecognition`,
  ],
  // Browsers connect to some elements before anybody clicks on them, and no policy covers that. So what makes one goes.
  [globalThis, "Audio DOMParser HTMLOutputElement Image Option TextTrackCue VTTCue XSLTProcessor"],
  // A class of one's own can be a link, and `new` makes one.
  [CustomElementRegistry.prototype, "define"],
  [
    document,
    "adoptNode createElement createElementNS execCommand implementation importNode open write writeln",
  ],
  [document.documentElement, "attachShadow cloneNode"],
  [Range.prototype, "createContextualFragment"],
];

/**
 * What makes elements out of a text. Browsers get new functions for it, some of them on a text or a comment, and so far
 * all of them say HTML in their name. So whatever says it goes, from everything that the window has.
 */
const READERS_OF_HTML = Object.values(Object.getOwnPropertyDescriptors(globalThis))
  .filter(({ value }) => typeof value === "function")
  .flatMap(({ value }): object[] => [value, value.prototype ?? {}])
  .map((where): Door => {
    const names = Object.getOwnPropertyNames(where);
    return [where, names.filter((name) => name.includes("HTML")).join(" ")];
  })
  .filter(([, names]) => names !== "");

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
  return [...DOORS, ...READERS_OF_HTML].flatMap(([where, names]) =>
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

/** The browser shows us each policy that we violate, at once. We wait only if one is missing. */
const SOON_MS = 100;
const LONGEST_WAIT_MS = 1000;

/**
 * Whether the policy came that the host sends as a header. It is the only one that may say `frame-ancestors`. We look for
 * no other header, so if only another one got lost, nobody here notices.
 */
export function hasHeaders(): Promise<boolean> {
  return new Promise((resolve) => {
    let isShown = false;
    addEventListener("securitypolicyviolation", ({ originalPolicy }) => {
      isShown = true;
      if (originalPolicy.includes("frame-ancestors")) resolve(true);
    });
    hasPolicy();
    // WebKit refuses that without showing a policy. It shows them for a style in an attribute. Other browsers aren't asked
    // for it, because all of them write such a style into the console as an error.
    setTimeout(() => {
      if (!isShown) document.body.setAttribute("style", "");
    }, SOON_MS);
    setTimeout(() => resolve(false), LONGEST_WAIT_MS);
  });
}
