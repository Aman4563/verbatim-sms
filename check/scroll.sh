#!/bin/bash
# In Apple's own Terminal: is the message still there at the sixth question? With one invented message, on a throwaway
# machine only.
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
printf 'Rs.4827.13 debited from A/c XX7731 on 12-12-26 to VPA zqxmark@okqqq. UPI Ref 663300118822. -ZQXBANK\n' >"$HOME/private-sms/messages.txt"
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
for key in r w r r r; do
  seen
  keys "keystroke \"$key\""
  sleep 1.5
done
echo "at the sixth question:"
seen
echo "lines with the message in all of the text, with what can be scrolled back: $(text | grep -c 'debited from')"
echo "first rows of all of the text:"
text | head -3 | cut -c1-60
