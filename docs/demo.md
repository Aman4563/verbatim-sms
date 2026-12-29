# The page

A page where anybody can paste a bank message and see what each tool makes of it. This file says how it is made, how a
message is kept in, and what stays open. It is online at
<https://verbatim-sms.vercel.app>, and `npm run page` opens it on your own computer.

## Which six messages it offers

**The rule looks at the labels alone.** By the time it was written, the tools had read these messages for the benchmark.

- **Two in each language:** one payment, and one message where nothing was paid. The English and the Hindi payment are money
  out, and the Hinglish one is money in.
- **A payment shows all four fields:** direction, amount, account and name. So there is something to read in each.
- **One is a warning about fraud,** and it is the Hindi one. The other two without a payment are of any other kind.
- **No two are of the same kind,** such as a card payment. The groups choose in the order above, and a kind that is taken is
  passed over.
- **Within its group, the message whose ID has the lowest SHA-256 is taken.** So nobody picks one that looks good or bad.
- **The English payment is there when the page opens.**

[`web/samples.ts`](../web/samples.ts) does this each time the page is built. If a label changes, the choice may
change with it.

## What it says about a reading

- **Our six messages have a label, so each field is marked:** right, wrong, or missed. A test compares every mark with the
  [results of the benchmark](../results/report.md). If nothing was paid, only the direction counts, as in the benchmark.
- **A tool that refuses the sender hasn't missed anything.** Three of the tools read only the messages of banks that they
  know. The page asks each tool itself, and then "Doesn't know this bank" stands in the place of its fields. The benchmark
  counts such a payment as not read.
- **What our checks find odd stands beside the value,** such as "not in the message". They don't know the right answer.
- **Nobody knows the right answer to a visitor's message.** So the page only says where the tools agree, and that all of them
  can still be wrong.
- **Money that comes in is always "claims money in".** A fake alert reads like a real one, and no text can show that money came.
- **Every number comes from [`results/summary.json`](../results/summary.json)** when the page is built, and the sentence about
  the labels from the same place as in the report.
- **The tools say in the page what they say in Node.** A test reads all public messages both ways, in three browsers.

## How a message is kept in

Your message isn't sent anywhere, and the page works without a network. Nobody should have to believe that, so this is how
it is done. We treat the tools as if they were hostile. They aren't, but they are other people's code.

| Lock                        | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **One file**                | Scripts, styles, typefaces and tools stand in the page itself. So its rules can name no address at all, not even the page's own, where a server could read what is asked.                                                                                                                                                                                                                                                                                 |
| **Sandbox**                 | The box is a frame with `sandbox="allow-scripts"` and nothing else. It has no origin, no storage, no forms and no new windows, and it can't send the tab to an address of its choice.                                                                                                                                                                                                                                                                     |
| **Policy**                  | It begins with `default-src 'none'`. Only the page's own scripts and styles may run, each named by its hash.                                                                                                                                                                                                                                                                                                                                              |
| **Outer page**              | [It takes two things from the frame](../web/page/main.ts): the word "ready", and a height. Otherwise a message could leave through it. Its own policy lets it send nothing either.                                                                                                                                                                                                                                                                        |
| **A worker for each tool**  | [Before the code of a tool runs](../web/tool/start.ts), everything is taken away that isn't plain JavaScript. The tool gets a sender and a text and can only answer. If it takes over 2 seconds, it is stopped.                                                                                                                                                                                                                                           |
| **Switched off in the box** | [What the sandbox and the policy leave open](../web/frame/lock.ts): WebRTC, the way back in the history of the tab, voices that are computed on a server, and what makes a new element out of a name, a text or a class. Browsers connect to some elements before anybody clicks. Whatever has HTML in its name goes too, wherever it is, because browsers get new functions for that.                                                                    |
| **Headers**                 | Lines that the server sends along with the page. A site that opened the page could hear the box if `Cross-Origin-Opener-Policy` didn't cut the two apart. So could one that shows the page in a frame, but the policy also comes as the header `Content-Security-Policy`, and there it says `frame-ancestors 'none'`. Chromium connects to an address before it checks whether the policy allows to go there, and only `Connection-Allowlist` stops that. |
| **Check at the start**      | If the sandbox or the policy got lost on the way, or the browser won't let go of something, the box takes no message and says why. If the policy didn't come as a header, it says that a way out is open. It looks for this header alone, so it doesn't notice if only another one is missing. To see its policies it tries what they forbid, and some browsers write that into their console.                                                            |

Nothing of a message is stored or put into an address, the title, the clipboard or the console. When somebody leaves the
page, the box is emptied.

**One-time passwords in the usual wordings are hidden before they are drawn, and the tools get zeros. We don't know every
wording, so leave such messages out.** [`web/frame/password.ts`](../web/frame/password.ts) looks for words such as code,
OTP, password or PIN, in Hindi and Hinglish too, and hides the digits near them, also if spaces, hyphens, stars or letters
stand in between. It rather hides too much: in a message that speaks of a password, every longer number goes that isn't
clearly something else. What only may be an amount, such as "1250 debited", stays if its own sentence doesn't speak of a
password. And if a sentence names a password but has no other number for it, the one after "is" or a colon goes, even if it
looks like an account, as in "Code to verify your account: 738291". The amount and the account of a payment have to stay
readable, and a test checks that on all public messages.

## Ways out, and what stops them

The box is built to have no way out. [`web/tests/ways.ts`](../web/tests/ways.ts) holds 64 ways to get something out of a
page. We know of none that still gets a message out. But we have missed some before, such as a link that is made from a class
of one's own in Firefox, or a word to a site that opened the page. The last one was the history of the tab: Firefox and
WebKit let the box send the whole tab back, and the site before could read a number from how far it went, so `history` is now
switched off in the box.

For each way, somebody on the same computer listens: for a connection, a request, a packet, the look-up of a name, a word to
another site, or a tab that comes back to one. The same ways are tried on a page without the locks, and there they have to
get out. Otherwise "nothing arrived" might only mean that an attack doesn't work. 63 of them can be tried in the box, and 13
where a tool runs, by a hostile tool.

So many of them get out in Chromium 161, Firefox 162 and WebKit 27.2, as Playwright builds them for Linux. That WebKit isn't
Safari, and the page wasn't tested in Safari.

| In force                                       | Chromium | Firefox | WebKit |
| ---------------------------------------------- | -------- | ------- | ------ |
| No lock                                        | 62       | 58      | 54     |
| Sandbox and policy                             | 18       | 11      | 10     |
| And what is switched off in the box            | 5        | 3       | 3      |
| And the headers: the page as it should be sent | 0        | 0       | 0      |
| From a tool's place, no lock                   | 13       | 13      | 11     |
| From a tool's place, the policy alone          | 0        | 0       | 0      |

The next table has the ways that the sandbox and the policy don't stop, with what stops them: they are switched off in the
box, or a header does it. If a single header gets lost, only its own ways are open, and a test checks that. "Silent" are
those that get nothing out of this browser even without a lock.

| Way                                                     | Chromium     | Firefox      | WebKit       |
| ------------------------------------------------------- | ------------ | ------------ | ------------ |
| fetch that is sent later                                |              | silent       | silent       |
| WebTransport                                            |              |              | silent       |
| frame inside the frame                                  | switched off |              |              |
| service worker                                          |              |              | silent       |
| prefetch                                                |              |              | silent       |
| preconnect                                              | switched off | switched off | switched off |
| preconnect by a class of one's own                      | switched off | switched off | silent       |
| preconnect by appendHTMLUnsafe                          | switched off | silent       | silent       |
| preconnect by streamAppendHTMLUnsafe                    | switched off | silent       | silent       |
| preconnect by afterHTMLUnsafe of a text                 | switched off | silent       | silent       |
| dns-prefetch                                            | switched off | switched off | switched off |
| preconnect to a name                                    | switched off | switched off | switched off |
| name of a link, looked up ahead                         | silent       | switched off | silent       |
| WebRTC over UDP                                         | switched off | switched off | switched off |
| WebRTC over TCP                                         | switched off | switched off | switched off |
| ping of a link                                          |              | silent       |              |
| download                                                | switched off |              |              |
| link to a new tab                                       |              |              | switched off |
| address of the frame                                    | a header     |              |              |
| address of the frame, with a text in its name           | a header     |              |              |
| link in the frame                                       | switched off |              |              |
| refresh of the frame                                    | switched off |              |              |
| word to a site that opened the page                     | a header     | a header     | a header     |
| answer to a site that opened the page and calls the box | a header     | a header     | a header     |
| word to a site that shows the page in a frame           | a header     | a header     | a header     |
| way back to the site before                             |              | switched off | switched off |

**A list is never complete, because browsers get new ways all the time.** So [a search](../web/tests/everything.ts) looks for
others. It calls the functions and sets the properties that a script in the box can reach, each with an address of its own.
That makes 80,000 to 300,000 tries, depending on the browser. Without the locks it hears from `innerHTML`, `fetch` and many
others. With them it hears nothing, and nothing makes an element of a new kind.

**The search can miss a way too.** It leaves out what moves the frame or the tab, such as `location` and `history`, and the
windows around it, such as `top`. The list has those ways, and some of them only a header stops. It also leaves out what asks
a person something. It can only guess what a function wants to be given, and it tries one step at a time.

## What stays open

- **Chromium before version 152, and a host that sends no headers.** In such a Chromium, the code of the box could move the
  frame to an address whose name holds a text. Without the headers it could do that in every Chromium, and in all browsers it
  could speak to a site that opened the page or shows it in a frame. Only our own code runs there, and it does neither. A tool
  can't. The box says so itself: it knows the version, and it sees whether the policy from the headers came. If a host loses
  nothing but `Connection-Allowlist` or `Cross-Origin-Opener-Policy`, the box doesn't notice.
- **Faint signals.** The code of the box can still add entries to the history of the tab, because `location.hash` can't be
  taken away from a page. Other sites in the same tab can count them: the next one, and the one before if somebody goes back
  to it. In our tests Chromium and Firefox kept 50 entries and WebKit 100, so this holds a small number, but no message. We
  haven't tried whether the box can give a signal by how busy it keeps the computer.
- **Extensions and keyboards.** An extension of the browser or a keyboard app can read what is typed, here as on every page.
  Some keyboards also keep what was copied.
- **Apps with a browser of their own.** Some apps show a website inside of themselves, and there they can read along.
- **Helpers of the browser.** Some translate or check the spelling on a server. The box asks them not to, with
  `translate="no"`, `spellcheck="false"` and `writingsuggestions="false"`. We can't test what a browser does with that.
- **Another page.** Whoever runs the server could send a different page tomorrow. `npm run build-page` makes the same file each
  time, on macOS as on Linux, and prints its SHA-256. The `test` job on GitHub prints it too, for every change.
  `curl -s <address> | shasum -a 256` gives the one of what a server sends to `curl`. A browser could get something else. To
  be sure, run `npm run page` yourself.

## What the host has to send

`npm run build-page` writes the page and a `vercel.json` with its five headers into `web/dist`. Any other host has to send
the same ones. The hashes in them change with every change of the page, so both files always belong together. A host that
can't set headers, such as GitHub Pages, leaves open what only they can close, and there the box says so. The page has to come
over HTTPS, because browsers ignore `Cross-Origin-Opener-Policy` otherwise.

`Connection-Allowlist` also covers links that somebody clicks on, so it lists the sites that the page links to.

## Is a hosted copy this page?

`npm run check-site <address>` builds the page from your checkout and asks the address for it. It says whether the same bytes
arrive at `/` and at `/index.html`, whether each of the five headers arrives once and unchanged, also where nothing is found,
whether `http://` leads to `https://`, and what else the server sends. Any header that could change what the page does counts
as a fault. A copy of an older or newer page fails too, so check out the commit that was published.

The check asks as a program does, and a server could answer a browser differently.
`SITE_URL=<address> npx playwright test live` looks at the same in a browser. It also reads a message there, watches that
nothing is asked of another address, and tries the ways out that only a header closes. Then it takes that header away, to see
that the way does get out from there.

## Try it

- `npm run pictures -- <folder>` photographs the page, light and dark. The README's picture is the first one of a laptop, cut
  below the table.
- `npm run page` serves the page on your own computer, with its headers.
- `npm run test:page` runs all of this in Chromium. On GitHub it runs in all three browsers for every change. The ways that
  need a name server run only there.
