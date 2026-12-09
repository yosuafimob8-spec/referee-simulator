// Wrap every .glb in a folder as JSON ({"glb": "<base64>"}, saved as <name>.glb.json) for hosts that can't
// serve binary .glb (e.g. a claude.ai artifact). The game decodes it in memory (no data: URL fetches).
// node scripts/glb-to-json.mjs dist-artifact/assets
import { readdirSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
const dir = process.argv[2];
for (const f of readdirSync(dir).filter((f) => f.endsWith('.glb'))) {
  writeFileSync(join(dir, f + '.json'), JSON.stringify({ glb: readFileSync(join(dir, f)).toString('base64') }));
  unlinkSync(join(dir, f));
  console.log('wrapped', f);
}
