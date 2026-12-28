#!/bin/sh
# Start a new app in the current folder: sh scripts/new.sh NAME
exec node "$(dirname "$0")/../cli/platelix.mjs" new "$@"
