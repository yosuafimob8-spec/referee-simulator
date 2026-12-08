/*
 * Copyright (c) 2026 Christopher Guindon
 *
 * This program and the accompanying materials are made available
 * under the terms of the Eclipse Public License 2.0,
 * which is available at https://www.eclipse.org/legal/epl-2.0/.
 *
 * Modified for Referee Simulator (brand values), 2026.
 *
 * SPDX-License-Identifier: EPL-2.0
 */

/**
 * The game's identity, in one place. Nothing else in the code should spell out the name:
 * the UI, the stadium boards, file names of exports and the default HTML metadata (through vite.config.ts
 * and src/siteMeta.ts) all read it from here. Where a particular site is hosted is not part of the brand:
 * hosts set it with the SITE_URL build variable or by replacing the page's metadata block.
 * Renaming the game means editing this file, `package.json`, the logo assets and the
 * docs — not hunting through the source.
 *
 * Deliberately **not** derived from the brand: saved-data keys (src/game/storage.ts) and achievement ids.
 * They must survive a rename, or players would lose their settings and progress.
 *
 * Plain constants only (no browser or Vite globals), because vite.config.ts imports this file in Node.
 */
export const BRAND = {
  /** The canonical display name. */
  name: 'Referee Simulator',
  /**
   * The logo's two lines, for layouts that need a shorter arrangement: the name is split, never changed.
   * The second line is the emphasised "XI" (football's starting eleven).
   */
  logoLines: ['Referee', 'Simulator'] as const,
  /** Short line under the logo. */
  tagline: '3D football referee simulation',
  /** One-sentence description for metadata and link previews. */
  description: 'A 3D football referee simulator for Android, built on the Open Clutch XI football engine.',
  maintainer: 'Referee Simulator team',
  maintainerUrl: '',
  contact: '',
  /** Prefix for files the game lets players download (exports, diagnostics). Lowercase, no spaces. */
  filePrefix: 'referee-simulator',
  /**
   * Name of the game's fictional international tournament. Never the name of a real competition.
   * See docs/gameplay/tournament.md.
   */
  tournamentName: 'XI Nations Cup',
  /** Text on the stadium's advertising boards. */
  boardText: 'REFEREE SIMULATOR',
} as const;
