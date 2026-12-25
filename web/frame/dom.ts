/** Makes the elements of the frame. `lock.ts` takes this away from everybody else, so it is kept here, out of reach. */
const createElement = document.createElement.bind(document);
const createElementNS = document.createElementNS.bind(document);

type Child = Node | string;

export function element<Tag extends keyof HTMLElementTagNameMap>(
  tag: Tag,
  attributes: Record<string, string> = {},
  ...children: Child[]
): HTMLElementTagNameMap[Tag] {
  const made = createElement(tag);
  for (const [name, value] of Object.entries(attributes)) made.setAttribute(name, value);
  // Text stays text here, whatever it looks like.
  made.append(...children);
  return made;
}

const SVG = "http://www.w3.org/2000/svg";

/** A small line drawing on a square of 16 by 16. It only repeats what the words beside it say. */
export function icon(path: string): SVGSVGElement {
  const svg = createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("aria-hidden", "true");
  const line = createElementNS(SVG, "path");
  line.setAttribute("d", path);
  svg.append(line);
  return svg;
}
