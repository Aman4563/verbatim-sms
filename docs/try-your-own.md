# Try it on your own messages, on your Mac

See how well the tools read the bank messages on your phone. You don't have to show them to anybody.

## What it does

A command reads a file of messages that you made. For each message it shows what the tools read, and you say whether that
is right. At the end it shows the counts once, such as 14 right and 2 wrong. **It keeps nothing.** It runs inside a lock
that is part of macOS (a "sandbox"), which denies the network and all writing. What the lock stops, and what it doesn't,
is below.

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

  With the ZIP file, nothing else has to be installed. For `git`, macOS may ask to install Apple's developer tools.

## 1. Make a folder

Open the app **Terminal**. Use that app, not a terminal inside an editor or a coding assistant. Type:

```sh
mkdir -m 700 ~/private-sms.noindex
touch ~/private-sms.noindex/messages.txt
chmod 600 ~/private-sms.noindex/messages.txt
```

Keep the ending `.noindex`: the search of macOS, Spotlight, leaves out folders with that ending (we tried). Without it,
Spotlight takes in the words of your messages.

The usual rights of the folder and the file now let you read them, and not other users of this Mac. An administrator of the
Mac can still read any file.

## 2. Type your messages into the file

**Type the messages by hand, while you look at your phone,** in the Terminal app here too. Five to ten are enough. Never send them to yourself by mail
or chat: then a server has them. Don't copy and paste them either: what you copy can be read by other apps, and may reach
your other devices.

```sh
nano -w ~/private-sms.noindex/messages.txt
```

This opens a simple editor inside Terminal. Type each message, and leave one empty line between two messages. To save,
press **Ctrl-O** and then **Return**. To leave, press **Ctrl-X**. Don't use TextEdit: in our try it changed words while
they were typed ("txn" became "ten"), and macOS remembered a name from the message.

- A message that has an empty line in it is taken as two messages.
- Leave out messages with one-time passwords. The command hides the usual kinds, but not every kind.
- We don't recommend any app or tool that exports messages. Such a program gets to read all of them.

## 3. Run it

In Terminal, go to your copy and run the command. With the ZIP file:

```sh
cd ~/Downloads/verbatim-sms-main
./try-private ~/private-sms.noindex/messages.txt
```

With `git clone`, the folder is `verbatim-sms`. If the window is too small to show a message together with its question,
the command asks you to make it larger; `s` leaves out the messages that don't fit. Press one key at each question:

| Key    | Meaning                             |
| ------ | ----------------------------------- |
| `r`    | right                               |
| `w`    | wrong                               |
| `n`    | not sure                            |
| `q`    | stop, and show the counts up to now |
| Ctrl-C | stop at once                        |

Your message stands above every question. Each question is asked once for all the tools that read the same. A `-` means that
a tool gave nothing. That is counted as "not read" without a question, even if there was nothing to read. "No payment" is
also what a tool says that couldn't read the message, and it is counted so, as in the
[published comparison](method.md). If you say that "No payment" is right, the other questions about that message are left
out.

## What you see at the end

One table: for each tool and each of the four fields, how many answers were right, wrong, not sure and not read. **It is
shown once and not saved.** Write down what you want to keep, then press `q`, and the screen is cleared.

There is no file of these counts, because it would give your messages away. In a test, a script worked out from such a
file alone which bank each invented message came from, and what kind it was. So think before you pass on what you wrote
down.

## Afterwards

Delete your file of messages, then close the window:

```sh
rm ~/private-sms.noindex/messages.txt*
```

The star is there because the editor may have left a second file, `messages.txt.save`.

## If a tool reads a message wrong

**Never post a real message, and no picture of the window,** not in a bug report either. Invent a message of the same
build, with another name, amount, account and date, and [report that one](../CONTRIBUTING.md).

## What the lock stops

- The network, also to your own Mac, and the look-up of names.
- The sockets of other programs.
- The services of macOS, such as the clipboard or opening a web address.
- Starting other programs. It can start Node again, inside the same lock.
- Writing, anywhere. So nothing can be saved, not even by mistake.
- Typing into your Terminal in your place (`TIOCSTI`), which could run something after the command has ended. Of the
  commands to the Terminal, only the five that the program needs are allowed.

Before it opens your file, the command tries these: it connects to your own Mac (in two ways, and from a second process),
to another computer's address, to another program's socket and to the service that looks up names; it sends a single
packet; it waits for a connection; it looks up a name; it asks one service of macOS, the one that knows the names of
users; it starts another program; and it makes a file. If one of these isn't refused, or the lock is
missing, it doesn't start. It tries one service of macOS, not each one, so the clipboard itself is not tried. The command to type into the
Terminal isn't tried at the start either, but in our tests.

It also refuses a file inside this repository, in iCloud Drive or another synced folder that it knows by its path, a file
that other users may read by its rights or its access list, the terminal of some editors, and a command that a coding
assistant seems to run. It notices editors and assistants by settings that some of them leave. Don't ask any assistant to
run it.

## What it doesn't promise

- **Nobody has tried to break out.** The ways out are tried by the check itself, one after the other. Nobody has let a
  program loose in the lock that wants to get a message out. Not tested either: backups, the clipboard shared with a
  phone, swap, crash reports and restored windows.
- **The locked command may read** all files that you can read, and the list of running programs. That is harmless only
  because it can't send or write anything.
- **Other programs on your Mac** can read your file, your screen or your keys: apps with access to your files, screen
  recording, screen sharing, remote control, keyboard helpers. The lock holds only this command.
- **The Terminal app** shows your messages, so it has them. The command clears the screen and what you can scroll back
  when it ends. A terminal that records its sessions, or `tmux` or `screen`, may keep a copy. So may macOS if it
  restores windows after you quit Terminal with the command still open. Ctrl-Z does nothing while your messages are
  shown.
- **If the command is killed from outside** (`kill -9`) or crashes as a whole, your messages can stay on the screen. Close
  the Terminal window: that also ends what is left of the command.
- **The tools are other people's code.** The lock holds them too, but it can't stop what is written to your Terminal,
  and some terminals act on special signs. We show such signs in your messages and in what a tool read as text.
- **The log of macOS** may name what the lock refused, with the path that a program asked for. The five tools ask for no
  path. A harmful one could put a piece of a message into such a path.
- **Backups**, such as Time Machine, may copy your file of messages while it exists. Deleting it later doesn't remove
  that copy.
- **The clipboard.** If you copy a message after all, other apps can read it, and it may reach your other devices.
- **The memory of the Mac.** macOS may put parts of memory on the disk. If a program crashes, macOS may write a report
  about it.
- **Synced folders** are recognised by their path only. A folder that another program syncs under a name of its own isn't
  noticed. Use `~/private-sms.noindex`.
- **This code.** The lock is made by `sandbox-exec`, which Apple calls deprecated and still ships. A later macOS may
  change it. The check at the start is there for that. You also trust your copy of this repository and your Node.
