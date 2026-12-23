# The runner for the two Kotlin tools

A small program that runs [PennyWise](https://github.com/sarim2000/pennywiseai-tracker)'s `parser-core` and
[txnparse](https://github.com/akshar2324/txnparse) in a locked-down container, for the benchmark in this repository.

**Licence: [AGPL-3.0](LICENSE), for this folder only.** The runner links to PennyWise, which is under that licence.
The rest of the repository is a separate program under Apache-2.0. The two exchange only lines of JSON, and nothing
from this folder is used in the web page. PennyWise and txnparse are the work of their authors, who have no part in
this benchmark. txnparse is under the MIT licence.

## Use

From the top folder of the repository, with Docker and Node 26:

```sh
npm run jvm-image                  # builds the image. Downloads about 1 GB
npm run test:docker                # the tests of the container
npm run tool-examples -- --jvm     # both tools on their own examples
```

`src/tools/jvm.ts` starts the container with everything it isn't allowed to do. One line goes in and one comes out for
each message, in the same order:

```json
{"id": "1", "text": "Rs.250.00 debited from A/c XX1234 to ASHA STORES", "sender": null, "receivedOn": "2026-12-22"}
{"id": "1", "tool": "txnparse", "reading": {"direction": "debit", "amount": "250", "accountTail": "1234", "counterparty": "ASHA STORES", "note": "read with its general rules"}}
{"id": "2", "tool": "txnparse", "error": "gave no answer in 2 seconds"}
```

The date may be left out. The amount is in rupees and is text, so that it is never rounded.

## How it is built

- **No source code of the tools is in this repository.** `fetch.sh` gets it at a fixed commit, inside the build
  container, and compares a SHA-256 of all the files.
- **Each tool is built with its author's own build file**, unchanged: for `parser-core` the one that its author made
  for containers.
- **Every package that Gradle downloads is compared with a SHA-256** in [`verification`](verification). `pin.sh` records
  new ones after a change of version. The two base images have a digest.
- **One piece comes from PennyWise's app, not from `parser-core`:** the functions that guess the bank when there is no
  sender. The build copies them out of the app's source as they are.

## How it runs

- No network, a disk that can't be written, 2 GB of memory, no rights, and not root.
- The tool runs in a process of its own. If it crashes, throws an error or gives no answer in 2 seconds, that process is
  replaced. If it had read other messages before, the message is tried once more in the new one, so an earlier message
  can't be the cause of a failure.
- An error is reported by its kind only, because its text may quote the message.

What the answers are taken to mean is in [`docs/method.md`](../../docs/method.md#the-kotlin-tools).
