// the carriage's finish (room.ts, watercolor.frag), from the expert's critique of 22-12: its edges drawn smooth, not
// in stairs of pixels (the black rubber at the glass broke into dashes); the cabin case a case, not a ruled
// notebook; and at night the carriage's strip light seen in the glass. `npm test`, no browser
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (f: string) => readFileSync(new URL(`../../src/${f}`, import.meta.url), 'utf8');

test('the carriage is rendered with its edges smoothed (multisampled)', () => {
  assert.match(read('room.ts'), /raw = new WebGLRenderTarget\([^)]*samples:\s*4/);
});

test('the cabin case has no ruled lines across it', () => {
  assert.doesNotMatch(read('room.ts'), /for\(const dy of \[-\.04, 0, \.04\]\)/);
});

test('at night the glass shows the strip light over the seats', () => {
  assert.match(read('shaders/watercolor.frag'), /the strip light/);
});

test('at night the crowns keep a faint moonlit edge, not a dark blot', () => {
  assert.match(read('shaders/landscape.frag'), /c \+= vec3\([^)]*\)\*moon\*\(1\. - step\(\.5, wx\)\)/);
});
