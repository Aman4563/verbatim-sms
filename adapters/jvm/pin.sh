#!/bin/sh
# Records the SHA-256 of every package that the three builds download, after a change of version. The builds run
# in Docker, like always. Read the changes before you commit them.
set -eu
cd "$(dirname "$0")"
docker build --target pins --build-arg PIN="--write-verification-metadata sha256" --output verification .
