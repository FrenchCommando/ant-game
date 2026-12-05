import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export const SITE_FILES = [
  'index.html',
  'style.css',
  'src/game.js',
  'src/levels.js',
  'src/audio.js',
];

export function computeSiteHash() {
  const hash = createHash('sha256');
  for (const relPath of SITE_FILES) {
    const raw = readFileSync(resolve(root, relPath), 'utf8').replace(/\r\n/g, '\n');
    hash.update(`${relPath}\0${raw}\0`);
  }
  return hash.digest('hex').slice(0, 12);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const swPath = resolve(root, 'sw.js');
  const version = computeSiteHash();
  const sw = readFileSync(swPath, 'utf8');
  const updated = sw.replace(/const VERSION = '[^']+';/, `const VERSION = '${version}';`);
  if (updated === sw) {
    console.log(`sw.js VERSION already ${version}`);
  } else {
    writeFileSync(swPath, updated, 'utf8');
    console.log(`Updated sw.js VERSION to ${version}`);
  }
}
