#!/bin/bash
# Makes the file of messages in TextEdit, as docs/try-your-own.md says, with keys only, saves it twice, deletes it with rm,
# and looks for what is left of an invented message. For a throwaway machine only.
set -u
ROOT=$(cd "$(dirname "$0")/.." && pwd -P)
STAMP=$(date +%s)
WORD="ZQX${STAMP}EDIT"
FILE=$HOME/private-sms/messages.txt
DATA=/System/Volumes/Data
keys() { perl -e 'alarm shift; exec @ARGV' 25 osascript -e "tell application \"System Events\" to $1" 2>&1 | head -1 | cut -c1-160; }
look() {
  echo "== $1: files that hold a message"
  sudo python3 -I "$ROOT/check/holds.py" "$WORD" "$STAMP" "$HOME/private-sms" "$HOME/Library" /private/var/folders "$DATA/.DocumentRevisions-V100"
}
echo "macOS $(sw_vers -productVersion)"
mkdir -m 700 "$HOME/private-sms"
touch "$FILE"
chmod 600 "$FILE"
open -e "$FILE"
sleep 10
FIRST="Rs.4827.13 debited from Acct XX7731 on 12-12-26 to $WORD. txn ref 663300118822"
keys "keystroke \"$FIRST\""
sleep 2
keys 'keystroke "s" using command down'
sleep 4
echo "typed: $FIRST"
echo "saved: $(cat "$FILE")"
keys 'key code 36'
keys 'key code 36'
keys "keystroke \"INR 773.19 spent on Card XX5519 at $WORD CAFE.\""
sleep 2
keys 'keystroke "s" using command down'
sleep 4
stat -f "after saving twice: %Sp, %l link(s), %z bytes" "$FILE"
look "while the file exists"
keys 'keystroke "q" using command down'
sleep 4
rm "$FILE"
sleep 5
look "right after rm"

echo "== without TextEdit: does Spotlight read a file, and does a folder named .noindex stop it?"
mkdir -m 700 "$HOME/plain-folder" "$HOME/quiet.noindex"
(umask 077; echo "Rs 5 to PLAIN$STAMP" >"$HOME/plain-folder/m.txt"; echo "Rs 5 to QUIET$STAMP" >"$HOME/quiet.noindex/m.txt")
sleep 120
echo "found in the plain folder: $(mdfind "PLAIN$STAMP" 2>/dev/null | wc -l | tr -d ' '), in the .noindex folder: $(mdfind "QUIET$STAMP" 2>/dev/null | wc -l | tr -d ' ')"
echo "the deleted messages: Spotlight finds $(mdfind "$WORD" 2>/dev/null | wc -l | tr -d ' ')"
look "two minutes after rm"
sleep 150
look "five minutes after rm"
