#!/bin/bash
# Starts src/private/try.ts inside a lock that stops everything on the network. This script never opens the file of
# messages. See docs/try-your-own.md.
set -u
ulimit -c 0 # no copy of the memory on disk if something crashes
umask 077

SANDBOX=/usr/bin/sandbox-exec
HERE=$(cd "$(dirname "$0")" && pwd -P)

refuse() {
  printf 'Not started: %s\n' "$1" >&2
  exit 3
}

[ $# -eq 1 ] || refuse "give one file of messages, such as: ./try-private ~/private-sms.noindex/messages.txt"
[ -n "${HOME:-}" ] || refuse "HOME is not set here. Open a new window of the Terminal app and try again."
[ "$(uname -s)" = Darwin ] || refuse "this works only on a Mac, because the lock is part of macOS."

# An assistant that runs commands sends what it reads to a server.
for name in CLAUDECODE CLAUDE_CODE_ENTRYPOINT CLAUDE_AGENT_SDK_VERSION CODEX_SANDBOX CODEX_CI CODEX_THREAD_ID \
  CURSOR_AGENT GEMINI_CLI OPENCODE CLINE_ACTIVE COPILOT_AGENT AI_AGENT AGENT; do
  [ -z "${!name:-}" ] || refuse "a coding assistant seems to be running this command ($name is set). An assistant \
sends what it reads to a server. Open the Terminal app yourself and run it there."
done
# So may the terminal of an editor: assistants and extensions there can read what it shows.
case "${TERM_PROGRAM:-}:${TERMINAL_EMULATOR:-}:${ZED_TERM:-}" in
vscode:* | zed:* | *:JetBrains* | *:true)
  refuse "this is the terminal of an editor, where an assistant or an extension may read along. Open the Terminal app \
and run it there."
  ;;
esac
{ [ -t 0 ] && [ -t 1 ] && [ -t 2 ]; } ||
  refuse "this is not a Terminal that a person types in, or its output goes to a file or another program."

# Whatever the caller left open could be a way out, so it is closed. No redirection may stand on this loop: bash would
# keep the old output under one of these numbers, and the loop would close it.
for ((fd = 3; fd < 200; fd++)); do eval "exec $fd>&-"; done

NODE=$(command -v node) || refuse "Node isn't installed. Version 26 or later is needed."
# Settings for Node from the shell, such as NODE_OPTIONS, are left behind.
clean() { /usr/bin/env -i HOME="$HOME" TERM="${TERM:-xterm}" LANG=en_US.UTF-8 "$@"; }
NODE=$(clean "$NODE" -p 'process.versions.node.split(".")[0] >= 26 ? process.execPath : ""')
[ -n "$NODE" ] || refuse "this Node is too old. Version 26 or later is needed."
[ -x "$SANDBOX" ] || refuse "the lock is missing: $SANDBOX isn't on this Mac."

# The real place of the file, behind any link. The file itself is not opened here.
INPUT=$(clean "$NODE" -e 'process.stdout.write(require("node:fs").realpathSync.native(process.argv[1]))' -- "$1" \
  2>/dev/null) || refuse "there is no file at $1"

# An access list can let others read a file whose usual rights don't. `ls` prints its entries below the first line.
ACL=$(/bin/ls -lde "$INPUT") || refuse "the rights of the file could not be read."
case "$(printf '%s\n' "$ACL" | tail -n +2)" in
*" allow "*) refuse "an access list lets others at the file. Make it clean with: chmod -N $(printf '%q' "$INPUT")" ;;
esac

# Something on this computer to try to reach from inside the lock. It ends by itself after a minute.
# The path of a socket may hold about 100 signs, so a long temporary folder won't do.
BASE=${TMPDIR:-/tmp}
[ "${#BASE}" -le 70 ] || BASE=/tmp
DIR=$(mktemp -d "${BASE%/}/try.XXXXXX") || refuse "no temporary folder could be made."
DIR=$(cd "$DIR" && pwd -P)
LISTENER=
finish() {
  status=$?
  [ -z "$LISTENER" ] || kill "$LISTENER" 2>/dev/null
  rm -f "$DIR/s" "$DIR/ports"
  rmdir "$DIR" 2>/dev/null
  # 0 and 3 are ends that try.ts chose, and then it has cleared the screen itself, or the window is gone. After anything
  # else it may not have.
  if [ "$status" != 0 ] && [ "$status" != 3 ]; then
    printf '\033[H\033[2J\033[3J\033[?1049l\033[H\033[2J\033[3J'
    stty sane 2>/dev/null
    printf 'Stopped before the end. The screen was cleared.\n'
  fi
}
trap finish EXIT
trap 'exit 130' INT
trap 'exit 129' HUP
trap 'exit 143' TERM

# `exec`, so that $! is the helper itself, and the end of this script ends it.
helper() { exec /usr/bin/env -i HOME="$HOME" "$NODE" "$@"; }
helper -e '
  const net = require("node:net");
  const fs = require("node:fs");
  process.chdir(process.argv[1]);
  const open = (where) => new Promise((done) => {
    const server = net.createServer((socket) => socket.destroy());
    server.on("error", () => done(0));
    server.listen(where, () => done(server.address().port ?? 1));
  });
  Promise.all([open({ port: 0, host: "127.0.0.1" }), open({ port: 0, host: "::1" }), open("s")]).then((ports) => {
    fs.writeFileSync("part", ports.join(" ") + "\n");
    fs.renameSync("part", "ports");
  });
  setTimeout(() => process.exit(), 60000);
' -- "$DIR" </dev/null >/dev/null 2>&1 &
LISTENER=$!
for ((i = 0; i < 100; i++)); do
  [ -s "$DIR/ports" ] && break
  sleep 0.1
done
read -r PORT4 PORT6 LOCAL <"$DIR/ports" 2>/dev/null || refuse "the check of the lock could not be prepared."
[ "$PORT4" != 0 ] && [ "$PORT6" != 0 ] && [ "$LOCAL" != 0 ] || refuse "the check of the lock could not be prepared."

clean "$SANDBOX" -D NODE="$NODE" -f "$HERE/no-network.sb" \
  "$NODE" --disable-sigusr1 --disable-warning=ExperimentalWarning \
  "$HERE/try.ts" "$1" "$INPUT" "$DIR" "$PORT4" "$PORT6"
status=$?
# 71 is how sandbox-exec says that it could not set up the lock.
[ "$status" != 71 ] || refuse "macOS did not set up the lock."
exit "$status"
