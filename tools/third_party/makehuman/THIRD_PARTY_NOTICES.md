# MakeHuman-derived footballer (CC0 1.0)

Files: `player-01.glb` (high detail), `player-01-match.glb` (match LOD), `player-01-low.glb` (low LOD).

- **Source:** https://github.com/ArjunD717/Web-Based-Football-Game, `assets/characters/`, pinned at commit
  `24f26bcd29d09d375867f1f9174e2d7bedf12dbb`. ChatGPT staged them on branch `assets/realistic-footballer`
  (`candidate-assets/makehuman/`). The file hashes match that branch.
- **Licence:** CC0 1.0 (public domain dedication), as stated in the upstream `assets/README.md`, copied here as
  `UPSTREAM_ASSETS_README.md`.
- **Body base:** a MakeHuman/MPFB anatomical base with a 53-bone game skeleton, repackaged by Innerscene.
  It is CC0 1.0, as recorded in `UPSTREAM_BASE_README.md`. MakeHuman's bundled system assets and its output
  are themselves CC0.
- **Character:** a fictional character ("Avery Cole", "Northbridge Athletic"). It depicts no real person and no
  real club.
- **Upstream kit artwork:** baked into the shirt and shorts textures, with a fictional sponsor, number and club
  name. `tools/prepare-makehuman.mjs` removes it, and the game draws its own kits by shader.

## Processing

`node tools/prepare-makehuman.mjs` writes `public/assets/player_mh0.glb`, `player_mh1.glb` and
`player_mh2.glb`. It:

- renames `Root`→`root` and `head`→`Head`, so the bones match the game's rig contract;
- drops the baked shirt and shorts colour textures;
- compresses the geometry with meshopt.

The animation is not baked into these files. At load time, the game retargets its own CC0 Quaternius clips
and its public-domain GameplayFootball clips to this skeleton (`src/animation/characters/assets.ts`).
