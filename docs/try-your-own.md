# Try it on your own messages, on your Mac

See how well the tools read the bank messages on your phone. You don't have to show them to anybody.

## What it does

A command reads a file of messages that you made. For each message it shows what the tools read, and you say whether that
is right. At the end it saves counts, such as "amount: 14 right, 2 wrong". It runs inside a lock that is part of macOS
(a "sandbox"). The lock stops the command from using the network. What the lock stops, and what it doesn't, is below.

It runs five readers: four open tools and a dozen lines of our own. It doesn't run the two Kotlin tools, which would need
a second program outside the lock, or the two small language models. Your file says nothing about who sent a message, so
no tool is told a sender. With a sender, some tools may read better or worse.

## What you need

- A Mac. This was tried on macOS 26, not on older versions.
- [Node](https://nodejs.org), version 26 or later.
- A copy of this repository. Either download
  [the ZIP file](https://github.com/Aman4563/verbatim-sms/archive/refs/heads/main.zip) and open it, which makes a folder
  `verbatim-sms-main` in your Downloads, or type in Terminal:

  ```sh
  git clone https://github.com/Aman4563/verbatim-sms.git
  ```

  Nothing else has to be installed.

## 1. Make a folder

Open the app **Terminal**. Use that app, not a terminal inside an editor or a coding assistant. Type:

```sh
mkdir -m 700 ~/private-sms
touch ~/private-sms/messages.txt
chmod 600 ~/private-sms/messages.txt
```

The usual rights of the folder and the file now let you read them, and not other users of this Mac. An administrator of the
Mac can still read any file.

## 2. Type your messages into the file

**Type the messages by hand, while you look at your phone.** Five to ten are enough. Never send them to yourself by mail
or chat: then a server has them. Don't copy and paste them either: what you copy can be read by other apps, and may reach
your other devices.

```sh
nano -w ~/private-sms/messages.txt
```

This opens a simple editor inside Terminal. Type each message, and leave one empty line between two messages. To save,
press **Ctrl-O** and then **Return**. To leave, press **Ctrl-X**. Don't use TextEdit: in our try it changed words while
they were typed ("txn" became "ten"), and macOS remembered a name from the message.

- A message that has an empty line in it is taken as two messages.
- Leave out messages with one-time passwords. The command hides the usual kinds, but not every kind.
- We don't recommend any app or tool that exports messages. Such a program gets to read all of them.
- If you close the window before you save, the editor may leave a file `messages.txt.save` in the folder. Delete it too.

## 3. Run it

In Terminal, go to your copy and run the command. With the ZIP file:

```sh
cd ~/Downloads/verbatim-sms-main
./try-private ~/private-sms/messages.txt
```

With `git clone`, the folder is `verbatim-sms`. If the window is too small to show a message together with its question,
the command asks you to make it larger; `s` leaves out the messages that don't fit. Press one key at each question:

| Key    | Meaning                             |
| ------ | ----------------------------------- |
| `r`    | right                               |
| `w`    | wrong                               |
| `n`    | not sure                            |
| `q`    | stop, and save the counts up to now |
| Ctrl-C | stop, and save nothing              |

Your message stands above every question. Each question is asked once for all the tools that read the same. A `-` means that
a tool gave nothing. That is counted as "not read" without a question, even if there was nothing to read. "No payment" is
also what a tool says that couldn't read the message, and it is counted so, as in the
[published comparison](method.md). If you say that "No payment" is right, the other questions about that message are left
out.

## What is kept

One file beside yours, `messages.counts.json`. For each tool and each of the four fields it holds how many answers were
right, wrong, not sure and not read. It also holds the number of messages and the versions of the tools and of Node. It
holds no text, name, amount, bank, sender or date, and nothing about the order of your messages.

The command publishes and sends nothing. The counts leave your Mac only if you pass them on, or if something else on your
Mac copies them, such as a backup.

**The counts say something about your messages, however many there are.** From the file alone, somebody can work out how
many messages you marked, how many of them you took to be payments, and, for a tool that reads only the banks it knows,
roughly how many came from such a bank. Open the file first: it is short, and you can read all of it.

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

Before it opens your file, the command tries these: it connects to your own Mac (in two ways, and from a second process),
to another computer's address, to another program's socket and to the service that looks up names; it sends a single
packet; it waits for a connection; it looks up a name; it asks one service of macOS, the one that knows the names of
users; it starts another program; and it makes a file in another folder. If one of these isn't refused, or the lock is
missing, it doesn't start. It tries one service of macOS, not each one, so the clipboard itself is not tried.

It also refuses a file inside this repository, in iCloud Drive or another synced folder that it knows by its path, a file
that other users may read by its rights or its access list, and a command that a coding assistant seems to run. It notices
an assistant by settings that some of them leave. Don't ask any assistant to run it.

## What it doesn't promise

- **Nobody has tried to break out.** The ways out are tried by the check itself, one after the other. Nobody has let a
  program loose in the lock that wants to get a message out. Not tested either: backups, the clipboard shared with a
  phone, swap, crash reports and restored windows.
- **Other programs on your Mac** can read your file, your screen or your keys: apps with access to your files, screen
  recording, screen sharing, remote control, keyboard helpers. The lock holds only this command.
- **The Terminal app** shows your messages, so it has them. The command clears the screen and what you can scroll back
  when it ends. A terminal that records its sessions, or `tmux` or `screen`, may keep a copy. So may macOS if it
  restores windows after you quit Terminal with the command still open. Ctrl-Z does nothing while your messages are
  shown.
- **If the command is killed from outside** (`kill -9`) or crashes as a whole, your messages can stay on the screen: close
  the Terminal window.
- **The tools are other people's code.** The lock holds them too, but it can't stop what is written to your Terminal,
  and some terminals act on special signs. We show such signs in your messages and in what a tool read as text. If a run
  is cut off, look into a counts file before you use it.
- **Backups**, such as Time Machine, may copy your file of messages while it exists. Deleting it later doesn't remove
  that copy.
- **The clipboard.** If you copy a message after all, other apps can read it, and it may reach your other devices.
- **The memory of the Mac.** macOS may put parts of memory on the disk. If a program crashes, macOS may write a report
  about it.
- **Synced folders** are recognised by their path only. A folder that another program syncs under a name of its own isn't
  noticed. Use `~/private-sms`.
- **This code.** The lock is made by `sandbox-exec`, which Apple calls deprecated and still ships. A later macOS may
  change it. The check at the start is there for that. You also trust your copy of this repository and your Node.
