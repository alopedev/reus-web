// the CI's design checks run in two halves at once (check.yml, `check.py parte1`/`parte2`): with the window painted
// in layers (22-12) the whole suite took about three hours in software rendering and the 150-min job was cut before
// it printed anything. Both halves together are the whole suite. `npm test`, no browser
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (f: string) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');

test('the CI runs both halves of check.py', () => {
  const ci = read('.github/workflows/check.yml');
  assert.match(ci, /parte:\s*\[1,\s*2\]/);
  assert.match(ci, /python scripts\/check\.py parte\$\{\{\s*matrix\.parte\s*\}\}/);
});

test('check.py knows both halves, and the first one is the one that compares the reference frames', () => {
  const py = read('scripts/check.py');
  assert.match(py, /first = part != \["parte2"\]/);
  assert.match(py, /second = part != \["parte1"\]/);
  assert.match(py, /if first:\s*\n\s*failures \+= await check_parity\(browser\)/);
});
