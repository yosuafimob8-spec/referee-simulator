# Proposed integration contract V0.1
Canonical types: src/shared/referee-contract.ts.

Football engine owns simulation clock, roster, ball, scores, physical contact, rendering, replay, AI, restarts and match phase. Referee module owns manual decision lifecycle, sanctions, review, evaluation and career. Do not auto-sanction in manual mode.

- FootballPort.snapshot(): match ID, simulation clock in match seconds, phase, score, roster and ball. Coordinates: meters, Y up, X/Z pitch.
- FootballPort.dispatch(command): apply synchronously and atomically; false means no mutation. Deduplicate stable command IDs.
- receive(incident, assessment): observations and separate evaluator metadata, stable IDs and monotonic time. Do not leak acceptable answers to the player. Adapter must determine review eligibility; static flags in V0.1 are a simplification.
- hold: whistle and stop; advantage: leave play live; decision: atomically apply final restart, score and discipline; review: hold as applicable and show actual replay. resume and abandon reserved.
- resolveAdvantage(clock, benefited): signal outcome or expiry, then human confirms. Adapter must handle goals and deferred discipline.
- finish(): only after authoritative end and no active decision. evaluate(): not comprehensive until missed/unreported incidents are counted.
- followCamera and moveIntent provide poses and velocity, not actual character animation or collision. mountHUD needs live roster, refresh, touch joystick and audio/gestures wiring.

Integration gates: real adapter atomicity and idempotency; full AI match with manual decisions; simultaneous events, missed calls, substitutions, injuries, added time, halftime and abandonment; actual replay/VAR; touch, Android frame pacing and save/resume. Audit competition-specific IFAB rules before release.
https://www.theifab.com/laws/latest/the-referee/
https://www.theifab.com/laws/latest/video-assistant-referee-var-protocol/
Defaults: second yellow review enabled, corner review disabled; advantage 3 seconds is a prototype gameplay parameter, not universal IFAB law.
