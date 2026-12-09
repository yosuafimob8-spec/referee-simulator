# Referee V0.3 GPT
Default first-person, optional third-person; manual look drag, joystick/sprint; aim to lock a player before whistle. Space whistle, E advantage, C switch camera, WASD move, Q/R rotate. Whistle is available during live play; freezes simulation while player chooses the decision. The UI never displays the engine's suggested decision or alerts for live detected offences. The engine applies the chosen restart on submission. Wrong whistles use the existing engine's simplified drop-ball implementation (indirect free kick), and count as errors. Goal and ball-out require resolution; no fabricated scores. VAR is a three-angle replay tool, not yet a fully IFAB-compliant protocol; replay may be requested even for non-reviewable situations in this prototype. Existing animated official shows cards via short third-person cut, not a dedicated first-person hand rig. Referee-only separation avoids most body overlap without changing player physics; dense crowd and edge cases still need QA. Stamina is gameplay tuning, not medical. No new career content. AI incidence frequency and model/animation upgrades remain Claude scope.

## Integrated engine V0.3
Native whistle creates dead-ball incident; menu no longer freezes engine except replay. Referee position synced; replay uses evidence API; extra radial submenu for dive, injury, confrontation. Model/animation and AI from Claude branch; no tuning changes. Drop-ball handling and VAR remain simplified. No new career content.


## V0.3.1 polish
Neutral reaction captions; manual player selection after whistle with distance-sorted active players, no answer hints; replay based on whistle/dead-ball evidence, not auto-selected offender. Android CI installs platform 35 and build-tools 35 explicitly instead of obsolete tools. APK debug only. Actual device performance, full first-person card-hand model, and model quality remain pending.


## V0.3.2
Original procedural first-person 3D referee arm, hand and card, animated on actual card events. Camera remains first-person; overlay rendered after world pass. Browser QA exercises the caution menu; the card capture is deliberately staged. Correctly ignored legal contacts/minor injuries count as correct. Existing player meshes remain CC0 Quaternius; no PES mesh or license claim. Offside and sliding tackle tuning require Claude's rebalancing; actual Android performance remains unmeasured.


## V0.3.3
Default match uses all 22 male bodies and short-hair variants; officials also use male bodies. Existing CC0 model still used, no new PES assets. Optional observation assistance ON by default, toggle OFF for unassisted manual referee: actual engine events only, no automatic whistles, no suggestion or sanction answer. Tap cue to look toward event. Report counts actual incidents. Separate bounded simulation elapsed from render smoothing to avoid 0.1s clipping of simulation at low FPS; benchmark uses true wall frame intervals. Five-seed natural manual test handles only required dead-ball decisions, not fabricated offences. Claude AI tuning unchanged.


## V0.3.4
Replay scrub, step at buffer sample rate, pause, variable playback and user-selected team reference line derived from recorded center positions, ball and second-last defender. Approximate line, not calibrated body-part VAR or automatic pass-time detection; no verdict shown. Career panel and qualification exam now usable at first kickoff; existing performance/XP/reputation rank ladder preserved. Protest response focuses a real reacting player and changes own composure only; no claim to change engine player reaction. New model replacement remains separate Claude task. Existing AI and physics unmodified.
