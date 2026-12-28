/** The fine line work of a passbook's cover: the same oval, turned a little each time. It is only there for the look. */
import { type Html, html } from "../html.ts";

/** Half a turn is enough, because an oval looks the same upside down. */
const turns = (count: number) => Array.from({ length: count }, (_, at) => (180 / count) * at);

function ring(rx: number, ry: number, count: number): Html[] {
  return turns(count).map(
    (angle) => html`<ellipse rx="${rx}" ry="${ry}" transform="rotate(${angle})" />`,
  );
}

export const rosette = (): Html =>
  html`<svg class="rosette" viewBox="-300 -300 600 600" aria-hidden="true">${[
    ...ring(290, 120, 36),
    ...ring(112, 40, 24),
  ]}</svg>`;
