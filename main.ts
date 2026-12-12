// Lanterndeep's hand-in program (Node 22, standard library only).
//
// The game is the game/ folder beside this file: plain static files a
// desktop browser loads offline (game/index.html and its ES modules, no
// library, no network request). This program copies game/ and screenshots/
// to /output and writes /output/dossier.json with the vendored make.fun
// library, exactly as the gate rebuilds it. Outside the grader,
// MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// Before copying, it measures every screenshot against the harness gate
// (3-4 images, each at most 256 KiB, long side at most 1280, short side at
// least 480) and refuses to write output on a violation, so an oversized
// or undersized shot can never silently leave the entry unrated.

import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const SHOT_MAX_BYTES = 262144; // 256 KiB
const SHOT_MAX_LONG_SIDE = 1280;
const SHOT_MIN_SHORT_SIDE = 480;

/** Pixel dimensions of a PNG (IHDR) or JPEG (first SOF segment), or null. */
function imageSize(bytes: Buffer): { width: number; height: number } | null {
  if (bytes.length > 24 && bytes.readUInt32BE(0) === 0x89504e47) {
    return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
  }
  if (bytes.length > 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < bytes.length) {
      if (bytes[offset] !== 0xff) return null;
      const marker = bytes[offset + 1]!;
      const length = bytes.readUInt16BE(offset + 2);
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { height: bytes.readUInt16BE(offset + 5), width: bytes.readUInt16BE(offset + 7) };
      }
      offset += 2 + length;
    }
  }
  return null;
}

/** Every screenshot-gate violation in screenshots/, one line each. */
function screenshotViolations(dir: string): string[] {
  const problems: string[] = [];
  if (!existsSync(dir)) return ['screenshots/ is missing'];
  const shots = readdirSync(dir).filter((name) => !name.startsWith('.')).sort();
  if (shots.length < 3 || shots.length > 4) {
    problems.push(`screenshots/ holds ${shots.length} images (the gate wants 3 to 4)`);
  }
  for (const name of shots) {
    const path = join(dir, name);
    const bytes = statSync(path).size;
    if (bytes > SHOT_MAX_BYTES) problems.push(`${name} is ${bytes} bytes (max ${SHOT_MAX_BYTES})`);
    const size = imageSize(readFileSync(path));
    if (!size) {
      problems.push(`${name} is neither a readable PNG nor JPEG`);
      continue;
    }
    const long = Math.max(size.width, size.height);
    const short = Math.min(size.width, size.height);
    if (long > SHOT_MAX_LONG_SIDE) problems.push(`${name} long side ${long}px (max ${SHOT_MAX_LONG_SIDE})`);
    if (short < SHOT_MIN_SHORT_SIDE) problems.push(`${name} short side ${short}px (min ${SHOT_MIN_SHORT_SIDE})`);
  }
  return problems;
}

const violations = screenshotViolations(join(here, 'screenshots'));
if (violations.length > 0) {
  console.error('main.ts: refusing to hand in; screenshot gate violations:');
  for (const problem of violations) console.error(`  ${problem}`);
  process.exit(1);
}

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });

// The scorer's caps: dossier text 160 KiB, at most 4 screenshots of
// 256 KiB, game/ at most 993 entries and 48 MiB, paths at most 1000 bytes.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: SHOT_MAX_BYTES },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};
writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
console.log('Lanterndeep handed in: game/, screenshots/ and dossier.json written.');
