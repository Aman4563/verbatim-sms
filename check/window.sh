#!/bin/bash
# In Apple's own Terminal, with one invented message: what is there after a window was closed, or after nano, and does a
# downloaded copy start? Prints numbers and names of files only. For a throwaway machine.
set -u
ROOT=$(cd "$(dirname "$0")/.." && pwd -P)
NODE_DIR=$(dirname "$(command -v node)")
WORD="ZQX$(date +%s)WIN"
FOLDER=$HOME/private-sms
limited() { perl -e 'alarm shift; exec @ARGV' 25 "$@" 2>&1; }
keys() { limited osascript -e "tell application \"System Events\" to $1" | head -1 | cut -c1-160; }
line() {
  keys "keystroke \"$1\""
  keys 'key code 36'
}
AREA='text area 1 of scroll area 1 of splitter group 1 of front window'
text() { limited osascript -e 'tell application "System Events" to tell process "Terminal" to get value of '"$AREA"; }
left() {
  ps -axo pid=,ppid=,tty=,stat=,%cpu=,command= | grep '[s]rc/private/try.ts' | awk '{print "   program", $1, "parent", $2, "line", $3, $4, "processor", $5}'
  echo "$1: $(ps -axo command= | grep -c '[s]rc/private/try.ts') still there"
  ps -axo pid=,command= | grep '[s]rc/private/' | awk '{print $1}' | while read -r one; do kill -9 "$one" 2>/dev/null; done
  sleep 1
}
fresh() {
  open -a Terminal
  sleep 4
  line ". ~/a"
  sleep 1
}
close_window() {
  keys 'keystroke "w" using command down'
  sleep 2
  keys 'key code 36'
  sleep 6
}
mkdir -m 700 "$FOLDER"
printf 'Rs.4827.13 debited from A/c XX7731 on 12-12-26 to VPA %s@okqqq. UPI Ref 663300118822.\n' "$WORD" >"$FOLDER/messages.txt"
chmod 600 "$FOLDER/messages.txt"
printf 'export PATH=%s:/usr/bin:/bin\ncd "%s"\n' "$NODE_DIR" "$ROOT" >"$HOME/a"
printf "printf '\\\\033[8;9;80t'\n" >"$HOME/small"
echo "macOS $(sw_vers -productVersion)"

echo "== 1. window closed at a question"
fresh
case "$(text)" in
  *error*) AREA='text area 1 of scroll area 1 of front window' ;;
esac
line "./try-private ~/private-sms/messages.txt"
sleep 9
echo "at a question: $(text | grep -c 'r/w/n/q')"
ps -axo pid,ppid,pgid,tty,stat,comm | grep -E "login|zsh|bash|node" | grep -v '??' | head -8
close_window
left "after closing"

echo "== 2. window closed at 'make this window larger'"
fresh
line ". ~/small"
sleep 1
line "./try-private ~/private-sms/messages.txt"
sleep 9
echo "asks for a larger window: $(text | grep -c 'Make this window larger')"
close_window
left "after closing"

echo "== 3. started with exec, window closed at a question"
fresh
line "exec ./try-private ~/private-sms/messages.txt"
sleep 9
echo "at a question: $(text | grep -c 'r/w/n/q')"
close_window
left "after closing"

echo "== 4. the script killed with -9, then the window closed"
fresh
line "./try-private ~/private-sms/messages.txt"
sleep 9
parent=$(ps -axo ppid=,command= | grep '[s]rc/private/try.ts' | awk 'NR==1{print $1}')
kill -9 "$parent"
sleep 2
echo "lines with the message on the screen: $(text | grep -c "$WORD")"
close_window
left "after closing"

echo "== 5. nano, saved and left with the keys of the guide"
fresh
line "touch ~/private-sms/n.txt; chmod 600 ~/private-sms/n.txt; nano -w ~/private-sms/n.txt"
sleep 3
keys "keystroke \"Rs.4827.13 debited from Acct XX7731 to $WORD. txn ref 663300118822\""
sleep 1
keys 'keystroke "o" using control down'
sleep 1
keys 'key code 36'
sleep 1
keys 'keystroke "x" using control down'
sleep 2
echo "saved as typed: $(grep -c "^Rs.4827.13 debited from Acct XX7731 to $WORD. txn ref 663300118822\$" "$FOLDER/n.txt"), $(stat -f %Sp "$FOLDER/n.txt")"
echo "lines with the message that can be seen or scrolled back to: $(text | grep -c "$WORD")"
close_window

echo "== 6. nano, window closed before saving"
touch "$HOME/stamp"
sleep 1
fresh
line "touch ~/private-sms/u.txt; chmod 600 ~/private-sms/u.txt; nano -w ~/private-sms/u.txt"
sleep 3
keys "keystroke \"INR 773.19 spent at $WORD CAFE\""
sleep 1
close_window
sudo grep -rl "$WORD" "$HOME" "$ROOT" /private/tmp /private/var/folders 2>/dev/null | grep -v "actions-runner\|/_temp/\|messages.txt$\|n.txt$" | while read -r one; do stat -f "holds it: %Sp %N" "$one"; done
echo "nano still running: $(ps -axo command= | grep -c '[n]ano -w\|[p]ico -w')"

echo "== 7. a downloaded copy, with Gatekeeper on"
spctl --status 2>&1
sudo spctl --global-enable 2>&1 | head -1
spctl --status 2>&1
mkdir -p "$HOME/Downloads"
curl -sfL -o "$HOME/Downloads/copy.zip" https://github.com/Aman4563/verbatim-sms/archive/refs/heads/try-private.zip || exit 1
xattr -w com.apple.quarantine "0083;$(printf '%x' "$(date +%s)");Safari;$(uuidgen)" "$HOME/Downloads/copy.zip"
open "$HOME/Downloads/copy.zip"
sleep 15
ls -ld "$HOME/Downloads/verbatim-sms-try-private" | awk '{print $1, $NF}'
xattr "$HOME/Downloads/verbatim-sms-try-private/try-private"
fresh
line "cd ~/Downloads/verbatim-sms-try-private; clear; ./try-private ~/private-sms/messages.txt"
sleep 12
echo "at a question: $(text | grep -c 'r/w/n/q')"
text | sed '/^$/d' | tail -4 | cut -c1-120
