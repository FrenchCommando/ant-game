import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { SITE_FILES, computeSiteHash } from '../scripts/update-sw-version.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

test('sw.js VERSION matches SHA-256 of precached site files', () => {
  const sw = readFileSync(resolve(root, 'sw.js'), 'utf8');
  const match = sw.match(/const VERSION = '([^']+)';/);
  assert.ok(match, 'sw.js must define VERSION');
  assert.equal(
    match[1],
    computeSiteHash(),
    'sw.js VERSION is stale; run `node scripts/update-sw-version.mjs`'
  );
});

test('sw.js precaches every site file and uses a 4s timeout', () => {
  const sw = readFileSync(resolve(root, 'sw.js'), 'utf8');
  for (const relPath of SITE_FILES) {
    assert.ok(existsSync(resolve(root, relPath)), `Missing ${relPath}`);
    assert.ok(sw.includes(`'/${relPath}'`), `sw.js PRECACHE_URLS missing /${relPath}`);
  }
  assert.ok(sw.includes("const NETWORK_TIMEOUT_MS = 4000;"), 'Expected 4s network timeout');
});
