#!/bin/bash
# Runs the command in Apple's own Terminal, in a window of the size that it opens with, with invented messages: what is
# visible at the first question, and what is left at the end. For a throwaway machine only.
set -u
ROOT=$(cd "$(dirname "$0")/.." && pwd -P)
NODE_DIR=$(dirname "$(command -v node)")
WORD="ZQX$(date +%s)TERM"
script() { perl -e 'alarm shift; exec @ARGV' 25 osascript "$@" 2>&1; }
tab() { script -e "tell application \"Terminal\" to get $1 of selected tab of front window"; }
run() {
  script -e "tell application \"Terminal\" to do script \"export PATH=$NODE_DIR:/usr/bin:/bin; cd '$1'; ./try-private $2\"" | head -1
}

mkdir -m 700 "$HOME/private-sms"
printf 'Rs.4827.13 debited from A/c XX7731 on 12-12-26 to VPA %s@okqqq. UPI Ref 663300118822.\n\nINR 773.19 spent on Card XX5519 at %s CAFE on 14-12-26.\n' "$WORD" "$WORD" >"$HOME/private-sms/messages.txt"
chmod 600 "$HOME/private-sms/messages.txt"

echo "== Apple's Terminal"
script -e 'tell application "Terminal" to activate' | head -1
sleep 5
run "$ROOT" "~/private-sms/messages.txt"
sleep 15
echo "window: $(tab 'number of columns') columns, $(tab 'number of rows') rows"
echo "at the first question, the message is in what is visible: $(tab contents | grep -c 'debited from')"
echo "at the first question, the message is in what can be scrolled back: $(tab history | grep -c 'debited from')"
echo "-- visible:"
tab contents | sed '/^$/d' | cut -c1-100 | head -30
echo "== press r until the end"
i=0
while [ $i -lt 30 ] && tab contents | grep -q 'r/w/n/q'; do
  script -e 'tell application "System Events" to keystroke "r"' | head -1
  sleep 1
  i=$((i + 1))
done
echo "pressed $i times"
echo "after the end, lines with a message in what can be scrolled back: $(tab history | grep -c "$WORD")"
tab history | sed '/^$/d' | tail -6 | cut -c1-120

echo "== the repository as a ZIP, marked as a download"
ZIP=$HOME/Downloads/verbatim.zip
mkdir -p "$HOME/Downloads"
curl -sfL -o "$ZIP" https://github.com/Aman4563/verbatim-sms/archive/refs/heads/try-private.zip || exit 1
xattr -w com.apple.quarantine "0083;$(printf '%x' "$(date +%s)");Safari;$(uuidgen)" "$ZIP"
open "$ZIP"
sleep 20
COPY=$(find "$HOME/Downloads" -maxdepth 1 -type d -name 'verbatim*' | head -1)
echo "unpacked to: ${COPY#"$HOME"/}"
ls -l@ "$COPY/try-private"
rm -f "$HOME/private-sms/messages.counts.json"
run "$COPY" "~/private-sms/messages.txt"
sleep 15
tab contents | sed '/^$/d' | tail -8 | cut -c1-120
