#!/bin/bash
# QA video set (V0.3). Incidents are searched in the browser itself (find:<type>[:<kind>][:<n>]).
R="node scripts/record.mjs"
$R "seed=7&quality=medium&cam=dynamic" qa/video/01-holding find:foul:holding 8 > qa/video/01.json
$R "seed=29&quality=medium&cam=dynamic" qa/video/02-dive find:dive 7 > qa/video/02.json
$R "seed=13&quality=medium&cam=dynamic" qa/video/03-confrontation find:confrontation 9 > qa/video/03.json
$R "seed=7&quality=medium&cam=dynamic" qa/video/04-offside find:offside 7 > qa/video/04.json
$R "seed=13&quality=medium&cam=dynamic" qa/video/05-handball find:handball 6 > qa/video/05.json
$R "seed=7&quality=medium&cam=dynamic" qa/video/06-injury find:injury 9 > qa/video/06.json
$R "seed=7&mode=manual&badref=1&quality=medium&cam=dynamic" qa/video/07-wrong-call-protest find:foul 10 > qa/video/07.json
$R "seed=3&quality=medium" qa/video/08-gameplay-45s 60 45 > qa/video/08.json
echo done > qa/video/DONE
