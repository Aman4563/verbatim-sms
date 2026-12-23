#!/bin/sh
# Runs inside the build container only.
#
#   fetch.sh FOLDER ADDRESS REVISION SHA256 PATH...
#     Get these paths of a repository at one commit. Git checks them against the commit, and we compare the
#     SHA-256 of all their SHA-256s.
#   fetch.sh --guess SOURCE TARGET
#     Copy the functions with which PennyWise guesses the bank, unchanged except for the word "actual".
set -eu

if [ "$1" = --guess ]; then
  {
    echo "package verbatimsms"
    echo "import com.pennywiseai.parser.core.bank.BankParser"
    echo "import com.pennywiseai.parser.core.bank.BankParserFactory"
    grep '^private val BODY_WORD = ' "$2"
    awk '/^internal actual fun parseBankSms\(/ { on = 1 } /^private fun toParsedBankSms\(/ { exit } on' "$2" |
      sed 's/^internal actual fun /internal fun /'
  } > "$3"
  exit
fi

folder=$1 address=$2 revision=$3 expected=$4
shift 4
git init --quiet "$folder"
cd "$folder"
git remote add origin "$address"
git sparse-checkout set --no-cone "$@"
git fetch --quiet --depth 1 --filter=blob:none origin "$revision"
git -c advice.detachedHead=false checkout --quiet FETCH_HEAD
[ "$(git rev-parse HEAD)" = "$revision" ]
rm -rf .git
actual=$(find . -type f | LC_ALL=C sort | xargs -d '\n' sha256sum | sha256sum | cut -d ' ' -f 1)
echo "$folder: SHA-256 $actual"
[ "$actual" = "$expected" ] || { echo "$folder: expected $expected" >&2; exit 1; }
