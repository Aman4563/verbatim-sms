# The page

A page where anybody can paste a bank message and see what each tool makes of it. This file says how it is made, how a
message is kept in, and what stays open. The page isn't online yet. `npm run page` opens it on your own computer.

## Which six messages it offers

**The rule was written on 2026-12-25, before anybody looked at what a tool answers to one of these messages.** It uses the
labels alone:

- **Two in each language:** one payment, and one message where nothing was paid. The English and the Hindi payment are money
  out, and the Hinglish one is money in.
- **A payment shows all four fields:** direction, amount, account and name. So there is something to read in each.
- **One is a warning about fraud,** and it is the Hindi one. The other two without a payment are of any other kind.
- **No two are of the same kind,** such as a card payment. The groups choose in the order above, and a kind that is taken is
  passed over.
- **Within its group, the message whose ID has the lowest SHA-256 is taken.** So nobody picks one that looks good or bad.
- **The English payment is there when the page opens.**

[`web/samples.ts`](../web/samples.ts) does this each time the page is built. If a label or a wording changes, the choice
may change with it, and never because of an answer.

## What it says about a reading

- **Our six messages have a label, so each field is marked:** right, wrong, or missed. A test compares every mark with the
  [results of the benchmark](../results/report.md). If nothing was paid, only the direction counts, as in the benchmark.
- **Nobody knows the right answer to a visitor's message.** So the page only says where the tools agree, and that all of them
  can still be wrong.
- **Money that comes in is always "claims money in".** A fake alert reads like a real one, and no text can show that money came.
- **Every number comes from [`results/summary.json`](../results/summary.json)** when the page is built, and the sentence about
  the labels from the same place as in the report.
- **The tools say in the page what they say in Node.** A test reads all public messages both ways, in three browsers.

## How a message is kept in

The page says that a message can't leave it. Nobody should have to believe that, so this is how it is done. We treat the
tools as if they were hostile. They aren't, but they are other people's code.

| Lock                        | What it does                                                                                                                                                                                                    |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **One file**                | Scripts, styles, typefaces and tools stand in the page itself. So its rules can name no address at all, not even the page's own, where a server could read what is asked.                                       |
| **Sandbox**                 | The box is a frame with `sandbox="allow-scripts"` and nothing else. It has no origin, no storage, no forms and no new windows, and it can't move the page around it.                                            |
| **Policy**                  | It begins with `default-src 'none'`. Only the page's own scripts and styles may run, each named by its hash.                                                                                                    |
| **Outer page**              | [It takes two things from the frame](../web/page/main.ts): the word "ready", and a height. Otherwise a message could leave through it. Its own policy lets it send nothing either.                              |
| **A worker for each tool**  | [Before the code of a tool runs](../web/tool/start.ts), everything is taken away that isn't plain JavaScript. The tool gets a sender and a text and can only answer. If it takes over 2 seconds, it is stopped. |
| **Switched off in the box** | [What no policy covers](../web/frame/lock.ts): WebRTC, voices that are computed on a server, and every way to make an element, because browsers connect to some of them before anybody clicks.                  |
| **Headers**                 | Chromium connects to an address before it checks whether the policy allows to go there. Only the header `Connection-Allowlist` stops that.                                                                      |
| **Check at the start**      | If the sandbox or the policy got lost on the way, the box takes no message and says why.                                                                                                                        |

A one-time password is hidden before the browser draws it, and the tools get zeros in its place. Nothing of a message is
stored or put into an address, the title, the clipboard or the console. When somebody leaves the page, the box is emptied.

## Ways out, and what stops them

[`web/tests/ways.ts`](../web/tests/ways.ts) holds every way we know to get something out of a page. For each one, a listener
on the same computer waits for a connection, a request, a packet or the look-up of a name. The same ways are tried on a
page without the locks, and there they have to get out. Otherwise "nothing arrived" might only mean that an attack doesn't
work. A hostile tool also tries them from the place where the tools run.

These are the results in Chromium 161, Firefox 162 and WebKit 27.2, as Playwright builds them for Linux. That WebKit isn't
Safari, and the page wasn't tested in Safari.

| In force                                       | Chromium                                                                                                                             | Firefox                                                | WebKit                                                                          |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------ | ------------------------------------------------------------------------------- |
| No lock                                        | Every way gets out, but for those below                                                                                              | Every way gets out, but for those below                | Every way gets out, but for those below                                         |
| Sandbox and policy                             | Open: WebRTC, connecting ahead, looking up names ahead, and the connection that comes before a refused move, download, link or frame | Open: WebRTC, connecting ahead, looking up names ahead | Open: WebRTC, connecting ahead, looking up names ahead, and a link to a new tab |
| And what is switched off in the box            | Open: the frame moves itself to another address. No request is sent, but the name is looked up, and a name can hold a text           | Nothing gets out                                       | Nothing gets out                                                                |
| And the headers: the page as it should be sent | Nothing gets out                                                                                                                     | Nothing gets out                                       | Nothing gets out                                                                |
| From where a tool runs, by the policy alone    | Nothing gets out                                                                                                                     | Nothing gets out                                       | Nothing gets out                                                                |

Not every browser has every way. These are silent even without a lock:

| Way                             | Chromium | Firefox | WebKit |
| ------------------------------- | -------- | ------- | ------ |
| fetch that is sent later        |          | silent  | silent |
| WebTransport                    |          |         | silent |
| service worker                  |          |         | silent |
| prefetch                        |          |         | silent |
| name of a link, looked up ahead | silent   |         | silent |
| ping of a link                  |          | silent  |        |

## What stays open

- **Chromium before version 152, and a host that sends no headers.** The code of the box could move the frame to an address
  whose name holds a text. Only our own code runs there, and it doesn't. A tool can't. In an older Chromium the box says so
  itself. Whether the host sent the header is something that the page can't see.
- **Extensions and keyboards.** An extension of the browser or a keyboard app can read what is typed, here as on every page.
- **Helpers of the browser.** Some translate or check the spelling on a server. The box asks them not to, with
  `translate="no"`, `spellcheck="false"` and `writingsuggestions="false"`. We can't test what a browser does with that.
- **Another page.** Whoever runs the server could send a different page tomorrow. `npm run build-page` makes the same file each
  time, on macOS as on Linux, and prints its SHA-256. The `test` job on GitHub prints it too, for every change.
  `curl -s <address> | shasum -a 256` gives the one of what a server sends.

## What the host has to send

`npm run build-page` writes the page and a `vercel.json` with its four headers into `web/dist`. Any other host has to send
the same ones. The hashes in them change with every change of the page, so both files always belong together. A host that
can't set headers, such as GitHub Pages, leaves the way in Chromium open.

`Connection-Allowlist` also covers links that somebody clicks on, so it lists the sites that the page links to.

## Try it

- `npm run page` serves the page on your own computer, with its headers.
- `npm run test:page` runs all of this in Chromium. On GitHub it runs in all three browsers for every change. The ways that
  need a name server run only there.
