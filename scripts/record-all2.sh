#!/bin/bash
# Second QA batch: try several seeds until the incident type occurs in the browser; closer camera.
R="node scripts/record.mjs"
try() { # name findspec seconds seeds...
  local name=$1 spec=$2 secs=$3; shift 3
  for s in "$@"; do
    $R "seed=$s&quality=medium&cam=dynamic&close=0.45" qa/video/$name $spec $secs > qa/video/$name.json
    grep -q '"video"' qa/video/$name.json && return 0
  done
}
try 02-dive find:dive 7 29 31 24757 32676 40595 50000 8919 1000 16838 48514
try 03-confrontation find:confrontation 9 13 17 23 8919 16838 56433 1000 3 5
try 05-handball find:handball 6 13 5 24757 16838 8919 1000 3
try 06-injury find:injury 9 7 13 1000 8919 16838 32676
try 09-holding-close find:foul:holding 8 7 3
try 10-slide-or-tackle find:foul:tackle 7 7 3 13
echo done > qa/video/DONE2
