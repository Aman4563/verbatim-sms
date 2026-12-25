/**
 * Calls the functions and sets the properties that a script in a page can reach, each time with an address of its own. A
 * list of names is never complete: browsers get new ways to make an element or to ask for something, and nobody has to
 * call them so. This isn't complete either. It leaves some out, guesses what a function wants, and tries one step at a time.
 */
export interface Search {
  /** With a # where the number of the try goes. */
  address: string;
  /** What the language itself brings. It can't ask for anything, and the search needs it whole. */
  language: string[];
  /** For how many things it has room. One that meets more hasn't looked at all of them. */
  room: number;
}

export interface Found {
  /** What was called or set. Its place in the list is the number in the address that it got. */
  tried: string[];
  /** What gave an element of a kind that wasn't in the page before. */
  made: string[];
  /** At how many things it looked. */
  things: number;
}

/** It runs inside the page, so it may use nothing but its argument. Afterwards the page is a ruin. */
export async function tryEverything({ address: form, language, room }: Search): Promise<Found> {
  /** They leave the page, lead back to where we are, or ask a person something. ways.ts tries the first by themselves. */
  const LEFT_OUT = new Set([
    ...language,
    ...`alert close confirm constructor frames globalThis history location navigation opener parent print prompt prototype
    reload self setInterval stop top window`.split(/\s+/),
  ]);
  /** Attributes that hold an address in some element, now or in old pages. */
  const ATTRIBUTES =
    `action archive attributionsrc background cite classid code codebase data formaction href
    imagesrcset longdesc lowsrc manifest ping poster profile src srcset style usemap xlink:href`.split(
      /\s+/,
    );
  const HTML = "http://www.w3.org/1999/xhtml";

  const [root, head, body] = [document.documentElement, document.head, document.body];
  const putBack = document.replaceChildren.bind(document);
  /** They can do more where they stand in the page than anywhere else. */
  const texts = [document.createTextNode("x"), document.createComment("x")];
  const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
  body.append(...texts);
  const elements = [...document.querySelectorAll("*")];
  const kinds = new Set(elements.map(({ localName }) => localName));
  const tried: string[] = [];
  const made = new Set<string>();
  const things: object[] = [];
  const seen = new Set<unknown>();

  function quietly<Value>(run: () => Value): Value | undefined {
    try {
      return run();
    } catch {
      return undefined;
    }
  }
  const isObject = (value: unknown): value is object =>
    typeof value === "function" || (typeof value === "object" && value !== null);
  const isNode = (value: unknown): value is Element =>
    isObject(value) && typeof quietly(() => (value as Node).nodeType) === "number";
  function add(thing: unknown) {
    if (!isObject(thing) || seen.has(thing) || things.length >= room) return;
    seen.add(thing);
    things.push(thing);
  }

  /** Elements of a new kind, in any of these. Afterwards they are gone, or everything after them would look guilty. */
  function takeNew(places: unknown[]): boolean {
    const found = places
      .filter(isNode)
      .flatMap((place) => [place, ...(quietly(() => [...place.querySelectorAll("*")]) ?? [])])
      .filter(({ nodeType, localName }) => nodeType === 1 && !kinds.has(localName));
    for (const element of found) quietly(() => element.remove());
    return found.length > 0;
  }

  async function attempt(name: string, target: unknown, run: (address: string) => unknown) {
    const address = form.replace("#", String(tried.length));
    tried.push(name);
    let result = quietly(() => run(address));
    if (result instanceof Promise)
      result = await Promise.race([result.catch(() => undefined), pause(10)]);
    if (result instanceof WritableStream) {
      const writer = quietly(() => (result as WritableStream).getWriter());
      const written = writer?.write(textFor(address)).then(() => writer.close());
      await Promise.race([written?.catch(() => undefined), pause(50)]);
    }
    if (takeNew([result, target, document, root])) made.add(name);
    else add(result);
    quietly(() => {
      if (document.documentElement !== root) putBack(root);
      if (head.parentNode !== root) root.prepend(head);
      if (body.parentNode !== root) root.append(body);
      for (const text of texts) if (text.parentNode !== body) body.append(text);
      root.hidden = false;
      body.hidden = false;
    });
  }

  const textFor = (address: string) =>
    `<link rel="preconnect" href="${address}"><img src="${address}"><a href="${address}">x</a><b>x</b>`;
  const optionsFor = (address: string) => ({
    url: address,
    href: address,
    src: address,
    icon: address,
    urls: [address],
    iceServers: [{ urls: `stun:${new URL(address).host}` }],
  });
  /** What a function could want, from the most likely on. */
  const givenFor = (address: string): unknown[][] => [
    [],
    [address],
    [address, address],
    ["GET", address],
    [optionsFor(address)],
    ["x", `url("${address}")`],
    // The text of a subtitle.
    [0, 1, textFor(address)],
    [textFor(address)],
    [textFor(address), "text/html"],
    ["beforeend", textFor(address)],
    ["insertHTML", false, textFor(address)],
    [`@import url("${address}");`],
    ["xml-stylesheet", `href="${address}" type="text/css"`],
    ["link"],
    [HTML, "link"],
    [root],
  ];
  const KINDS_OF_GIVEN = givenFor("http://x.example/").length;

  /** A class of one's own can be a link too, and then `new` makes one. */
  async function makeOwn(name: string, target: object, define: (...given: unknown[]) => unknown) {
    class Own extends HTMLLinkElement {}
    await attempt(name, target, () => {
      Reflect.apply(define, target, [`own-${tried.length}`, Own, { extends: "link" }]);
      return new Own();
    });
  }

  async function call(name: string, target: object, run: (...given: unknown[]) => unknown) {
    for (let which = 0; which < KINDS_OF_GIVEN; which += 1)
      await attempt(name, target, (address) =>
        Reflect.apply(run, target, givenFor(address)[which] ?? []),
      );
    await makeOwn(name, target, run);
    if (!/^[A-Z]/.test(run.name)) return;
    for (let which = 0; which < 7; which += 1)
      await attempt(`new ${name}`, target, (address) =>
        Reflect.construct(run, givenFor(address)[which] ?? []),
      );
  }

  async function set(name: string, target: object, key: string) {
    for (const valueFor of [
      (address: string) => address,
      (address: string) => `url("${address}")`,
      textFor,
    ])
      await attempt(name, target, (address) => {
        Reflect.set(target, key, valueFor(address));
        // Only what is drawn is loaded.
        return void body.offsetWidth;
      });
  }

  // These come first, because what follows leaves little of the page.
  for (const kind of kinds) {
    const element = elements.find(({ localName }) => localName === kind);
    for (const attribute of ATTRIBUTES)
      if (element !== undefined)
        await attempt(`${attribute} of ${kind}`, element, (address) => {
          const value = attribute === "style" ? `background: url("${address}")` : address;
          element.setAttribute(attribute, value);
          return void body.offsetWidth;
        });
  }
  add(body.style);
  add(document);
  add(globalThis);
  for (const kind of kinds) add(elements.find(({ localName }) => localName === kind));
  for (const text of texts) add(text);
  add(quietly(() => document.createRange()));
  add(quietly(() => new CSSStyleSheet()));

  /** Most things share their functions. Each is tried on two of them. */
  const times = new Map<unknown, number>();
  const isDone = (what: unknown) => {
    const count = times.get(what) ?? 0;
    times.set(what, count + 1);
    return count > 1;
  };
  for (let at = 0; at < things.length; at += 1) {
    const thing = things[at] as object;
    let owner: object | null = thing;
    while (owner !== null && owner !== Object.prototype && owner !== Function.prototype) {
      const here = owner;
      const place =
        here === globalThis
          ? "window"
          : (quietly(() =>
              typeof here === "function" ? here.name : (here.constructor as { name: string }).name,
            ) ?? "?");
      for (const key of Reflect.ownKeys(here)) {
        if (typeof key !== "string" || LEFT_OUT.has(key)) continue;
        const one = quietly(() => Object.getOwnPropertyDescriptor(here, key));
        const name = `${place}.${key}`;
        if (typeof one?.value === "function") {
          if (!isDone(one.value)) await call(name, thing, one.value);
          add(one.value);
        } else if (one?.set !== undefined) {
          if (!isDone(one.set)) await set(name, thing, key);
        } else if (one?.writable && here === thing) await set(name, thing, key);
        else add(one?.value);
        // What stands behind it can have functions of its own, such as `document.implementation`.
        if (one?.get !== undefined) add(quietly(() => Reflect.get(here, key, thing)));
      }
      owner = Object.getPrototypeOf(here);
    }
  }
  return { tried, made: [...made].sort(), things: things.length };
}
