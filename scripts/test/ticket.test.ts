// the train's sheet on a phone (src/ticket.ts, 23-12): a ticket with its two ends, how long it takes and every stop
// with its time, and under the perforation what to do with it. `npm test`; check.py keeps the look and the closing
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shown, type Shown } from '../../src/shown.ts';
import { ticket, journeyPart } from '../../src/ticket.ts';
import type { ViewState } from '../../src/state.ts';

const HOME: ViewState = { dir: 'casa', useNow: true, minute: null, day: null, ave: false, town: '71400', station: '71801' };
const quiet = { line: () => undefined, read: () => null };
const at = (min: number, v = HOME, k?: unknown) => shown({ date: '2026-10-01', min }, v, quiet, k ? { train: () => k as never } : undefined) as Extract<Shown, { kind: 'train' }>;
const words = (html: string) => html.replace(/<svg.*?<\/svg>/g, '').replace(/&nbsp;/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

test('the ticket says when it leaves, both ends with their times, and how long', () => {
  const html = ticket(at(600).trip);
  assert.match(words(html), /^✕ R15 Sants → Reus Surt en 3 min /);
  assert.match(words(journeyPart(at(600).trip)), /^10:03 1 h 30 min 11:33 Sants Reus$/);
});
test('every stop is on it, with the time the train calls there, one tap away', () => {
  const html = ticket(at(600).trip), stops = [...html.matchAll(/<li><b>(\d\d:\d\d)<\/b> ([^<]+)<\/li>/g)];
  assert.equal(stops.length, 6);
  assert.equal(stops[0][2], 'Vilanova i la Geltrú');
  assert.ok(stops.every((s, i) => i === 0 || s[1] > stops[i - 1][1]));
  assert.match(html, /<summary>6 parades<\/summary>/);
});
test('a late train shows the times it now has, the timetable’s struck beside them', () => {
  const t = at(600, HOME, { estat: 'circula', retard: 25, parada: '' }).trip;
  assert.match(journeyPart(t), /<s>10:03<\/s>/); assert.match(words(journeyPart(t)), /10:28 .*11:58/);
});
test('the wagon rides the line only while the train is on its way', () => {
  assert.ok(!journeyPart(at(600).trip).includes('vago'));
  assert.ok(journeyPart(at(630, { ...HOME, useNow: false, minute: 603 }).trip).includes('vago'));
});
test('buying comes first; telling home and reminding side by side under it', () => {
  const html = ticket(at(600, { ...HOME, useNow: false, minute: 663 }).trip);
  assert.ok(html.indexOf('class="comprar"') < html.indexOf('class="avisa"') && html.indexOf('class="avisa"') < html.indexOf('class="recorda"'));
});

// the ticket's price (Àlex 25-12, option A): at the top right of the ticket, as a printed one; what it is, under it
test('the ticket prints its price at the top, and says it is a single ticket at Renfe’s price', () => {
  const t = at(600).trip;
  assert.deepEqual(t.price, { euros: 10.2 });
  assert.match(words(ticket(t)), /^✕ R15 Sants → Reus Surt en 3 min 10,20 € /);
  assert.match(ticket(t), /<span class="preu">10,20&nbsp;€<\/span><\/h3>/);
  assert.match(words(ticket(t)), / Bitllet senzill, preu de Renfe\. /);
  const fast = ticket({ ...t, price: { variable: true } });
  assert.match(words(fast), /^✕ R15 Sants → Reus Surt en 3 min Preu variable /);
  assert.doesNotMatch(fast, /Bitllet senzill/);
  const none = ticket({ ...t, price: null });
  assert.doesNotMatch(none, /class="preu|Bitllet senzill/);
});
