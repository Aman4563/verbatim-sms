#!/bin/bash
# Runs the command in Apple's own Terminal, in a window of the size that it opens with, with keys only and invented
# messages: what is visible at the first question, and what is left at the end. For a throwaway machine only.
set -u
ROOT=$(cd "$(dirname "$0")/.." && pwd -P)
NODE_DIR=$(dirname "$(command -v node)")
WORD="ZQX$(date +%s)TERM"
limited() { perl -e 'alarm shift; exec @ARGV' 25 "$@" 2>&1; }
keys() { limited osascript -e "tell application \"System Events\" to $1" | head -1 | cut -c1-160; }
line() {
  keys "keystroke \"$1\""
  keys 'key code 36'
}
AREA='text area 1 of scroll area 1 of splitter group 1 of front window'
# All text of the window, as a screen reader gets it: with what can be scrolled back
text() {
  limited osascript -e 'tell application "System Events" to tell process "Terminal" to get value of '"$AREA"
}

# Which signs of that text are in the window now, as "from, to". A line of the message is seen only if it lies in there.
visible() {
  limited osascript -e 'tell application "System Events" to tell process "Terminal" to get value of attribute "AXVisibleCharacterRange" of '"$AREA"
}
seen() {
  text >"$RUNNER_TEMP/text"
  visible >"$RUNNER_TEMP/range"
  python3 -I - "$RUNNER_TEMP/text" "$RUNNER_TEMP/range" <<'END'
import re, sys
text = open(sys.argv[1], encoding="utf-8").read()
numbers = [int(n) for n in re.findall(r"\d+", open(sys.argv[2]).read())]
print("  signs in all:", len(text), " visible range:", numbers)
for name, word in (("the message", "debited from"), ("the first question", "[r/w/n/q]")):
    at = text.rfind(word)
    print(f"  {name} stands at {at}", "" if len(numbers) != 2 or at < 0 else ("VISIBLE" if numbers[0] <= at + 1 <= numbers[1] else "NOT VISIBLE"))
END
}

mkdir -m 700 "$HOME/private-sms"
printf 'Rs.4827.13 debited from A/c XX7731 on 12-12-26 to VPA %s@okqqq. UPI Ref 663300118822.\n\nINR 773.19 spent on Card XX5519 at %s CAFE on 14-12-26.\n' "$WORD" "$WORD" >"$HOME/private-sms/messages.txt"
chmod 600 "$HOME/private-sms/messages.txt"
printf 'export PATH=%s:/usr/bin:/bin\ncd "%s"\n' "$NODE_DIR" "$ROOT" >"$HOME/a"

echo "== Apple's Terminal"
open -a Terminal
sleep 8
case "$(text)" in
  *error*) AREA='text area 1 of scroll area 1 of front window' ;;
esac
echo "the text is in: $AREA"
line ". ~/a"
line "stty size"
sleep 2
text | sed '/^$/d' | tail -3 | cut -c1-120
line "./try-private ~/private-sms/messages.txt"
sleep 12
seen
echo "at the first question, lines with the message in all that a screen reader gets: $(text | grep -c 'debited from')"
text | sed '/^$/d' | head -4 | cut -c1-100
echo "== press r until the end"
i=0
while [ $i -lt 30 ] && text | grep -q 'r/w/n/q'; do
  keys 'keystroke "r"'
  sleep 1
  i=$((i + 1))
done
echo "pressed $i times"
sleep 1
echo "after the end, lines with a message in what can be scrolled back: $(text | grep -c "$WORD")"
text | sed '/^$/d' | tail -8 | cut -c1-120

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
printf 'cd "%s"\nclear\n' "$COPY" >"$HOME/b"
open -a Terminal
sleep 2
line ". ~/b"
line "./try-private ~/private-sms/messages.txt"
sleep 12
text | sed '/^$/d' | tail -8 | cut -c1-120
