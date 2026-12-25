# Try it on your own messages, on your Mac

See how well the tools read the bank messages on your phone. You don't have to show them to anybody.

## What it does

A command reads a file of messages that you made. For each message it shows what the tools read, and you say whether that
is right. At the end it saves counts, such as "amount: 14 right, 2 wrong". It runs inside a lock that is part of macOS
(a "sandbox"). The lock stops the command from using the network, so it can't send your messages anywhere.

It runs five readers: four open tools and a dozen lines of our own. It doesn't run the two Kotlin tools, which would need
a second program outside the lock, or the two small language models. Your file says nothing about who sent a message, so
no tool is told a sender. With a sender, some tools may read better or worse.

## What you need

- A Mac.
- [Node](https://nodejs.org), version 26 or later.
- A copy of this repository. Nothing else has to be installed.

## 1. Make a folder

Open the app **Terminal**. Use that app, not a terminal inside an editor or a coding assistant. Type:

```sh
mkdir -m 700 ~/private-sms
touch ~/private-sms/messages.txt
chmod 600 ~/private-sms/messages.txt
open -e ~/private-sms/messages.txt
```

The folder and the file can now be read by you and not by other users of this Mac.

## 2. Put messages into the file

Type or paste each message into the window that opened. Leave one empty line between two messages. Save the file.

- A message that has an empty line in it is taken as two messages.
- Leave out messages with one-time passwords. The command hides the usual kinds, but not every kind.
- We don't recommend any app or tool that exports messages. Such a program gets to read all of them.
- Keep the file as plain text.

## 3. Run it

In Terminal, go to your copy of this repository and type:

```sh
./try-private ~/private-sms/messages.txt
```

Press one key at each question:

| Key    | Meaning                             |
| ------ | ----------------------------------- |
| `r`    | right                               |
| `w`    | wrong                               |
| `n`    | not sure                            |
| `q`    | stop, and save the counts up to now |
| Ctrl-C | stop, and save nothing              |

Each question is asked once for all the tools that read the same. A `-` means that a tool gave nothing. That is counted as
"not read" without a question, even if there was nothing to read. If you say that "No payment" is right, the other
questions about that message are left out.

## What is kept

One file beside yours, `messages.counts.json`. For each tool and each of the four fields it holds how many answers were
right, wrong, not sure and not read. It also holds the number of messages and the versions of the tools and of Node. It
holds no text, name, amount, bank, sender or date, and nothing about the order of your messages.

Nothing is published. The counts leave your Mac only if you pass them on. Open the file first: it is short, and you can
read all of it. With fewer than 20 messages, counts say something about your messages.

## Afterwards

Delete your file of messages:

```sh
rm ~/private-sms/messages.txt
```

## What the lock stops

- The network, also to your own Mac, and the look-up of names.
- The sockets of other programs.
- The services of macOS, such as the clipboard or opening a web address.
- Starting other programs. It can start Node again, inside the same lock.
- Writing any file except the counts.

Before it opens your file, the command tries these ways out. If one is open, or the lock is missing, it doesn't start.
It also refuses a file inside this repository, in iCloud Drive or another synced folder that it knows by its path, a file
that others on the Mac can read, and a command that a coding assistant seems to run.

## What it doesn't promise

- **Other programs on your Mac** can read your file, your screen or your keys: apps with access to your files, screen
  recording, screen sharing, remote control, keyboard helpers. The lock holds only this command.
- **The Terminal app** shows your messages, so it has them. The command clears the screen and what you can scroll back
  when it ends. A terminal that records its sessions, or `tmux` or `screen`, may keep a copy. So may macOS if it
  restores windows after you quit Terminal with the command still open. If the command is paused with Ctrl-Z, your
  messages stay on the screen. The program inside the lock could also write special signs to the Terminal that some
  terminals act on. Ours writes none from your messages or from what a tool read.
- **Backups**, such as Time Machine, may copy your file of messages while it exists. Deleting it later doesn't remove
  that copy.
- **The clipboard.** What you copy can be read by other apps, and may be shared with your other devices. Turn off
  Universal Clipboard (System Settings, General, AirDrop & Handoff) or type the messages.
- **The memory of the Mac.** macOS may put parts of memory on the disk (macOS encrypts this). If a program crashes,
  macOS writes a report about where it crashed.
- **Synced folders** are recognised by their path only. A folder that another program syncs under a name of its own isn't
  noticed. Use `~/private-sms`.
- **This code.** The lock is made by `sandbox-exec`, which Apple calls deprecated and still ships. A later macOS may
  change it. The check at the start is there for that. You also trust your copy of this repository and your Node.
