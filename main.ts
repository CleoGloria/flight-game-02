// FIREBREAK — "Scoop. Drop. Save the Pines."
// Entry builder for make.fun bounty best-flight-game-20261220-1200:
// copies game/ and screenshots/ into the output directory and writes
// dossier.json with make.fun's vendored library (vendor/makefun-game.ts,
// copied unchanged). Run with Node 22+: `node main.ts`.
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = dirname(fileURLToPath(import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR || '/output';

mkdirSync(out, { recursive: true });
for (const part of ['game', 'screenshots']) {
  rmSync(join(out, part), { recursive: true, force: true });
  cpSync(join(here, part), join(out, part), { recursive: true });
}

const dossier = buildDossier(out, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
});
writeFileSync(join(out, 'dossier.json'), dossier);
console.log(`dossier.json: ${Buffer.byteLength(dossier)} bytes -> ${out}`);
