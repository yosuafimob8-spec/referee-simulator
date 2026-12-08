/*
 * Referee Simulator — shared presentation settings types.
 * Derived from Open Clutch XI src/game/settings.ts (Copyright (c) 2026 Christopher Guindon).
 *
 * SPDX-License-Identifier: EPL-2.0
 */

/** Render quality preset (see src/render/renderer.ts). */
export type Quality = 'low' | 'medium' | 'high' | 'ultra';

/** Gameplay camera modes of the baseline camera (src/camera, owned by the Referee/Camera team). */
export type CameraMode = 'broadcast' | 'dynamic' | 'tactical';
