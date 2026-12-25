#!/bin/bash
# What stays of an invented message after rm, if it was pasted into TextEdit, or typed into nano? And does Spotlight read
# the file? The words are never printed, because the log of this machine is a file as well. For a throwaway machine only.
set -u
ROOT=$(cd "$(dirname "$0")/.." && pwd -P)
STAMP=$(date +%s)
DATA=/System/Volumes/Data
FOLDER=$HOME/private-sms
keys() { perl -e 'alarm shift; exec @ARGV' 25 osascript -e "tell application \"System Events\" to $1" 2>&1 | grep -i error | cut -c1-160; }
look() {
  echo "-- $2"
  sudo python3 -I "$ROOT/check/holds.py" "$1" "$STAMP" "$FOLDER" "$HOME/Library" /private/var/folders "$DATA/.DocumentRevisions-V100"
}
same() { if [ "$(cat "$1")" = "$2" ]; then echo "saved exactly as given"; else echo "CHANGED while it was entered"; fi; }
mkdir -m 700 "$FOLDER"

echo "== pasted into TextEdit"
PASTED="ZQX${STAMP}PASTE"
TEXT="Rs.4827.13 debited from Acct XX7731 on 12-12-26 to $PASTED. txn ref 663300118822 dont share. $PASTED"
(umask 077; touch "$FOLDER/p.txt")
open -e "$FOLDER/p.txt"
sleep 10
printf '%s' "$TEXT" | pbcopy
keys 'keystroke "v" using command down'
sleep 2
keys 'keystroke "s" using command down'
sleep 4
same "$FOLDER/p.txt" "$TEXT"
keys 'keystroke "q" using command down'
sleep 4
printf 'nothing' | pbcopy
rm "$FOLDER/p.txt"
sleep 45
look "$PASTED" "45 seconds after rm"

echo "== typed into nano in the Terminal"
TYPED="ZQX${STAMP}NANO"
TEXT="Rs.4827.13 debited from Acct XX7731 on 12-12-26 to $TYPED. txn ref 663300118822 dont share. $TYPED"
(umask 077; touch "$FOLDER/n.txt")
open -a Terminal
sleep 8
keys 'keystroke "nano -w ~/private-sms/n.txt"'
keys 'key code 36'
sleep 2
keys "keystroke \"$TEXT\""
sleep 2
keys 'keystroke "o" using control down'
sleep 1
keys 'key code 36'
sleep 1
keys 'keystroke "x" using control down'
sleep 2
same "$FOLDER/n.txt" "$TEXT"
stat -f "%Sp %l link(s)" "$FOLDER/n.txt"
rm "$FOLDER/n.txt"
keys 'keystroke "q" using command down'
sleep 45
look "$TYPED" "45 seconds after rm"

echo "== typed into TextEdit once more"
AGAIN="ZQX${STAMP}AGAIN"
(umask 077; touch "$FOLDER/t.txt")
open -e "$FOLDER/t.txt"
sleep 8
keys "keystroke \"Rs.4827.13 debited from Acct XX7731 on 12-12-26 to $AGAIN. txn ref 663300118822 dont share. $AGAIN\""
sleep 2
keys 'keystroke "s" using command down'
sleep 4
keys 'keystroke "q" using command down'
sleep 4
rm "$FOLDER/t.txt"
sleep 45
look "$AGAIN" "45 seconds after rm"

echo "== Spotlight, in this folder only"
FOUND="ZQX${STAMP}SPOT"
(umask 077; echo "Rs 5 paid to $FOUND" >"$FOLDER/s.txt")
i=0
while [ $i -lt 18 ] && [ "$(mdfind -onlyin "$FOLDER" "$FOUND" 2>/dev/null | wc -l | tr -d ' ')" = 0 ]; do
  sleep 5
  i=$((i + 1))
done
echo "after $((i * 5)) seconds it finds: $(mdfind -onlyin "$FOLDER" "$FOUND" 2>/dev/null | wc -l | tr -d ' ')"
