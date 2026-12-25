"""holds.py <word> <seconds since 1970> <folder>...: names of files changed since then that hold the word, as UTF-8 or UTF-16."""
import os
import stat
import sys

word, since = sys.argv[1], float(sys.argv[2])
forms = {"UTF-8": word.encode(), "UTF-16": word.encode("utf-16-le")}
seen = 0
closed = set()
for root in sys.argv[3:]:
    if not os.path.isdir(root):
        print("  no such folder:", root)
        continue
    for folder, _, files in os.walk(root, onerror=lambda e: closed.add((e.filename, type(e).__name__))):
        for name in files:
            path = os.path.join(folder, name)
            try:
                info = os.lstat(path)
                if not stat.S_ISREG(info.st_mode) or max(info.st_mtime, info.st_ctime) < since:
                    continue
                seen += 1
                with open(path, "rb") as handle:
                    data = handle.read(60_000_000)
                found = [form for form, raw in forms.items() if raw in data]
                if found:
                    print("  HOLDS IT:", path, found, stat.filemode(info.st_mode))
            except OSError as error:
                closed.add((path, type(error).__name__))
print(f"  {seen} changed files read, {len(closed)} could not be opened")
for path, why in sorted(closed)[:12]:
    print("  not opened:", path, why)
