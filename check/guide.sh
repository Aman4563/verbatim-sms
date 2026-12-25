#!/bin/bash
# Does what docs/try-your-own.md says, in TextEdit and in Apple's Terminal, with invented messages, and looks for them
# afterwards. For a throwaway machine only.
set -u
ROOT=$(cd "$(dirname "$0")/.." && pwd -P)
NODE_DIR=$(dirname "$(command -v node)")
WORD="ZQX$(date +%s)GUIDE" # not written in this file, so that only copies of a message are found
SINCE=$(date +%s)
FILE=$HOME/private-sms/messages.txt
DATA=/System/Volumes/Data
look() {
  echo "== $1: files that hold a message"
  sudo python3 -I "$ROOT/check/holds.py" "$WORD" "$SINCE" "$HOME" /private/var/folders /private/tmp "$DATA/.DocumentRevisions-V100"
}
say() { osascript -e "$1" 2>&1 | head -3 | cut -c1-300; }

sw_vers | tr '\n' ' '
csrutil status
mdutil -s / "$DATA" 2>&1 | tr '\n' ' '
echo

echo "== step 1 of the guide"
mkdir -m 700 "$HOME/private-sms"
touch "$FILE"
chmod 600 "$FILE"
open -e "$FILE"
sleep 10
say 'tell application "TextEdit" to get {name, path} of documents'

echo "== step 2: type a message, save, add another, save again"
say 'tell application "TextEdit" to activate'
sleep 2
say "tell application \"System Events\" to keystroke \"Rs.4827.13 debited from Acct XX7731 on 12-12-26 to $WORD. Avl Bal INR 91346.57 -- txn ref 663300118822 (dont share)\""
sleep 2
say 'tell application "System Events" to keystroke "s" using command down'
sleep 4
stat -f "after saving: %Sp %l link(s) %z bytes" "$FILE"
ls -le "$FILE" | cut -c1-60
echo "typed:  Rs.4827.13 debited from Acct XX7731 on 12-12-26 to $WORD. Avl Bal INR 91346.57 -- txn ref 663300118822 (dont share)"
echo "saved:  $(cat "$FILE")"
if ! grep -q "$WORD" "$FILE"; then
  echo "typing did not arrive, so the text is set by a script instead"
  say "tell application \"TextEdit\" to set text of front document to \"Rs.4827.13 debited from A/c XX7731 on 12-12-26 to $WORD.\""
  say 'tell application "TextEdit" to save front document'
  sleep 3
fi
say 'tell application "System Events" to key code 36'
say 'tell application "System Events" to key code 36'
say "tell application \"System Events\" to keystroke \"INR 773.19 spent on Card XX5519 at $WORD CAFE on 14-12-26.\""
sleep 1
say 'tell application "System Events" to keystroke "s" using command down'
sleep 4
stat -f "after saving again: %Sp %l link(s) %z bytes" "$FILE"
look "while the file exists"
echo "Spotlight finds: $(mdfind "$WORD" 2>/dev/null | wc -l | tr -d ' ')"
say 'tell application "TextEdit" to quit'
sleep 3

echo "== step 3: in Apple's Terminal"
say 'tell application "Terminal" to activate'
sleep 4
say "tell application \"Terminal\" to do script \"export PATH=$NODE_DIR:/usr/bin:/bin; cd '$ROOT'; ./try-private ~/private-sms/messages.txt\""
sleep 12
say 'tell application "Terminal" to get history of selected tab of front window' | tail -2
shown() { osascript -e 'tell application "Terminal" to get history of selected tab of front window' 2>/dev/null; }
echo "while it runs, lines with the message in what can be scrolled back: $(shown | grep -c "$WORD")"
shown | sed '/^$/d' | tail -6 | cut -c1-140
i=0
while [ $i -lt 40 ] && shown | grep -q 'r/w/n/q'; do
  osascript -e 'tell application "Terminal" to activate' -e 'tell application "System Events" to keystroke "r"' >/dev/null 2>&1
  sleep 0.7
  i=$((i + 1))
done
echo "pressed r $i times"
sleep 2
echo "after the end, lines with the message in what can be scrolled back: $(shown | grep -c "$WORD")"
echo "what the Terminal shows after the end:"
shown | sed '/^$/d' | tail -8 | cut -c1-140
ls -la "$HOME/private-sms"
look "after the command ended"

echo "== a window that is closed at a question"
rm -f "$HOME/private-sms/messages.counts.json"
say "tell application \"Terminal\" to do script \"export PATH=$NODE_DIR:/usr/bin:/bin; cd '$ROOT'; ./try-private ~/private-sms/messages.txt\""
sleep 10
echo "lines with the message: $(shown | grep -c "$WORD")"
say 'tell application "Terminal" to close front window saving no'
sleep 5
echo "processes left: $(ps -axo command | grep -c '[s]rc/private/try.ts')"
say 'tell application "Terminal" to quit'
sleep 4
look "after the window was closed"

echo "== step 4: delete the file"
rm "$FILE"
sleep 5
look "right after rm"
sleep 120
look "two minutes after rm"
echo "Spotlight finds: $(mdfind "$WORD" 2>/dev/null | wc -l | tr -d ' ')"
echo "crash reports: $(find "$HOME/Library/Logs/DiagnosticReports" -name '*node*' -newer "$ROOT/check/guide.sh" 2>/dev/null | wc -l | tr -d ' ')"
