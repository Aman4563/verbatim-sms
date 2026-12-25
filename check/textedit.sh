#!/bin/bash
# Makes the file of messages in TextEdit, as docs/try-your-own.md says, saves it twice, deletes it with rm, and looks for
# what is left of an invented message. For a throwaway machine only.
set -u
ROOT=$(cd "$(dirname "$0")/.." && pwd -P)
WORD="ZQX$(date +%s)EDIT"
SINCE=$(date +%s)
FILE=$HOME/private-sms/messages.txt
DATA=/System/Volumes/Data
script() { perl -e 'alarm shift; exec @ARGV' 25 osascript "$@" 2>&1 | head -2 | cut -c1-200; }
look() {
  echo "== $1: files that hold a message"
  sudo python3 -I "$ROOT/check/holds.py" "$WORD" "$SINCE" "$HOME" /private/var/folders "$DATA/.DocumentRevisions-V100"
}
echo "$(sw_vers -productVersion), $(csrutil status), $(mdutil -s / 2>&1 | tr '\n' ' ')"
mkdir -m 700 "$HOME/private-sms"
touch "$FILE"
chmod 600 "$FILE"
open -e "$FILE"
sleep 10
script -e 'tell application "TextEdit" to get path of documents'
FIRST="Rs.4827.13 debited from Acct XX7731 on 12-12-26 to $WORD. txn ref 663300118822 (dont share)"
script -e 'tell application "TextEdit" to activate' -e 'delay 1' -e "tell application \"System Events\" to keystroke \"$FIRST\""
sleep 2
script -e 'tell application "System Events" to keystroke "s" using command down'
sleep 4
if grep -q "$WORD" "$FILE"; then
  echo "typed: $FIRST"
  echo "saved: $(cat "$FILE")"
else
  echo "the keys did not arrive; the text is set by a script instead"
  script -e "tell application \"TextEdit\" to set text of front document to \"$FIRST\""
  script -e 'tell application "TextEdit" to save front document'
  sleep 4
fi
stat -f "after saving: %Sp, %l link(s), %z bytes" "$FILE"
sleep 3
script -e "tell application \"TextEdit\" to set text of front document to (text of front document) & return & return & \"INR 773.19 spent on Card XX5519 at $WORD CAFE.\""
script -e 'tell application "TextEdit" to save front document'
sleep 4
stat -f "after saving again: %Sp, %l link(s), %z bytes" "$FILE"
look "while the file exists"
script -e 'tell application "TextEdit" to quit'
sleep 3
rm "$FILE"
sleep 5
look "right after rm"
sleep 150
look "two and a half minutes after rm"
