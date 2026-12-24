// how each trip of the board reads (src/board.ts), against the frozen timetable (scripts/baseline/red.json): the words
// of a row and what a screen reader hears of it, on a desktop and on a phone. `npm test`, no browser: check.py keeps
// the look. A row is read as check.py reads the page: tags dropped, the route left out, spaces collapsed
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shown, type Shown } from '../../src/shown.ts';
import { board } from '../../src/board.ts';
import type { ViewState } from '../../src/state.ts';
import type { Known } from '../../src/retards.ts';

const REUS = '71400', SANTS = '71801';
const HOME: ViewState = { dir: 'casa', useNow: true, minute: null, day: null, ave: false, town: REUS, station: SANTS };
const quiet = { line: () => undefined, read: () => null };
const at = (date: string, hm: string, v: ViewState) => {
  const [h, m] = hm.split(':').map(Number), s = shown({ date, min: h * 60 + m }, v, quiet);
  assert.equal(s.kind, 'train'); return s as Extract<Shown, { kind: 'train' }>;
};
// (a time stands in the board's cells, a flap per digit: its pieces read as one word)
const read = (html: string) => html.replace(/<span class="rec[^]*$/, '').replace(/<\/?[iu]>/g, '')
  .replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').replace(/ ,/g, ',').trim();
const desk = (v: ViewState, date: string, hm: string) => board(at(date, hm, v), v.dir === 'casa', false).map(read);

// the departures are a split-flap board like the name's (23-12): each digit of a time stands in its own cell, the colon
// between them, and the time still reads as one word
test('every time of the board stands in cells, a flap per digit, and reads whole', () => {
  for(const phone of [false, true]) for(const row of board(at('2026-10-01', '10:00', HOME), true, phone).filter(r => !r.includes('seg'))){
    const cells = [...row.matchAll(/<span class="[^"]*\bcells\b[^"]*"[^>]*>(.*?)<\/span>/g)].map(m => m[1]);
    assert.equal(cells.length, 2);
    for(const c of cells) assert.match(c, /^<i>\d<\/i><i>\d<\/i><u>:<\/u><i>\d<\/i><i>\d<\/i>$/);
  }
});
test('a time in cells is one thing to a screen reader, not five', () => {
  for(const phone of [false, true]) for(const row of board(at('2026-10-01', '10:00', HOME), true, phone).filter(r => !r.includes('seg')))
    assert.equal([...row.matchAll(/cells[^>]* role="img" aria-label="\d\d:\d\d"/g)].length, 2);
});
test('a countdown with hours is set smaller: it shares its line with the arrival', () => {
  const long = (hm: string) => /class="soon llarg"/.test(board(at('2026-10-01', hm, HOME), true, false)[0]);
  assert.equal(long('10:00'), false);
  assert.equal(long('00:30'), true);
});
// a later train chosen on the ruler is not «el pròxim»: it says when it leaves, on a phone too, whose line stayed empty (23-12)
test('a later train chosen says how long it is until it leaves', () => {
  const later: ViewState = { ...HOME, useNow: false, minute: 663 };
  assert.equal(desk(later, '2026-10-01', '10:00')[0], 'R15 11:03 surt, en 1 h 3 min → 12:33');
  assert.equal(read(board(at('2026-10-01', '10:00', later), true, true)[0]), 'R15 11:03 → 12:33 en 1 h 3 min');
});
test('on a desktop the train’s route is a line of its own under its times', () => {
  const [big] = board(at('2026-10-01', '10:00', HOME), true, false);
  assert.match(big, /<span class="w">(?:(?!class="rec).)*<\/span> <span class="fl">→<\/span> <span class="t arr cells"/);
  assert.match(big, /<span class="rec"/);
});

test('a train that stops nowhere on its way keeps its line, bare', () => {
  const [big] = board(at('2026-10-01', '21:30', BACK), false, false);
  assert.match(big, /<span class="rec" aria-hidden="true"><b style="left:0"><\/b><b style="left:100%"><\/b><span class="tram"><\/span><span class="s pleg"/);
});

test('a weekday morning, Sants → Reus: the next regional with its countdown, then the one after it', () => {
  assert.deepEqual(desk(HOME, '2026-10-01', '10:00'), ['R15 10:03 el pròxim, en 3 min → 11:33', 'R15 11:03 després → 12:33']);
});

// the window first on a phone (Àlex 19-10, P2 on one line): the board is one line, the highlighted time alone; the next trip is on the ruler and in the sheet. No card, no stub on the board («Compra»
// heads the board, by the days: timetable.ts). A desktop keeps both trips
test('on a phone the board shows the highlighted train, and the next one small at the end of its second line', () => {
  const v = at('2026-10-01', '10:00', HOME), rows = board(v, true, true);
  assert.equal(rows.length, 2);
  assert.match(rows[0], /^<button type="button" class="trip big"/);
  assert.doesNotMatch(rows.join(''), /carta|talo/);
  // «i si perdo aquest?» (23-12, the critic's first): pressing it makes it the train shown, never opens its sheet
  assert.match(rows[1], /^<button type="button" class="tt seg" data-m="663"/);
  assert.equal(read(rows[1]), 'després 11:03');
  assert.equal(label(rows[1]), 'Mostra el de després: R15 de les 11:03, arriba a les 12:33');
});
// a cancelled train is not the next one: the train you can take is
test('after a cancelled train, the one below is «el pròxim», on a desktop and a phone', () => {
  assert.match(read(atLive({ estat: 'cancelat' }, false)[1]), /^R15 11:03 el pròxim → 12:33$/);
  assert.equal(read(atLive({ estat: 'cancelat' }, true)[1]), 'el pròxim 11:03');
});

const BACK: ViewState = { ...HOME, dir: 'bcn' };
test('Reus → Sants at night: today’s last AVE from Camp de Tarragona, then tomorrow’s first regional, «demà»', () => {
  assert.deepEqual(desk(BACK, '2026-10-01', '21:30'), ['AV 22:17 el pròxim, en 47 min → 22:59 des de Camp de Tarragona', 'R15 05:36 demà → 07:07']);
});

// on a phone the trip is a button in two lines (C, Àlex 24-11): its times, and under them the countdown and where it
// arrives when that is not the town; no «›» («Agafa’l» is the sign). What a screen reader hears is the whole trip and
// that it opens its detail
const label = (html: string) => html.match(/aria-label="([^"]*)"/)?.[1];
test('on a phone the board keeps the times, and the trip says itself in full to a screen reader', () => {
  const rows = board(at('2026-10-01', '10:00', HOME), true, true);
  assert.deepEqual(rows.slice(0, 1).map(read), ['R15 10:03 → 11:33 en 3 min']);
  assert.deepEqual(rows.slice(0, 1).map(label), ['R15 de les 10:03, surt en 3 min, arriba a les 11:33. Veure el detall i comprar']);
  const night = board(at('2026-10-01', '21:30', BACK), false, true);
  assert.deepEqual(night.map(read), ['AV 22:17 → 22:59 en 47 min · surt de Camp de Tarragona']);
  assert.deepEqual(night.map(label), ['AV de les 22:17 des de Camp de Tarragona, surt en 47 min, arriba a les 22:59. Veure el detall i comprar']);
});

// a fast train to the town’s other station (Àlex 24-11, C): the phone's row says where to get off, never only the sheet
test('on a phone, a fast train to the other station says on the board where it arrives', () => {
  const v: ViewState = { ...HOME, useNow: false, minute: 595, ave: true };
  const [row] = board(at('2026-10-01', '09:50', v), true, true);
  assert.equal(read(row), 'AV 09:55 → 10:26 en 5 min Camp de Tarragona');   // under its arrival, and the countdown stays
  assert.equal(board(at('2026-10-01', '09:50', v), true, true).length, 1, 'the station takes the place of the next train');
  assert.doesNotMatch(row, /›/);
});

test('on a desktop the other trip is a button that names itself', () => {
  const [, next] = board(at('2026-10-01', '10:00', HOME), true, false);
  assert.equal(label(next), 'R15 de les 11:03, arriba a les 12:33');
});

// the live delay of the train shown (Renfe's feed): a fake of what the page knows of each train. At 10:00 on 01-10 the
// train shown from Sants is the R15 15005, 10:03 → 11:33
const live = (k: Known) => ({ train: (n: string) => n === '15005' ? k : undefined });
const atLive = (k: Known, phone: boolean) => board(shown({ date: '2026-10-01', min: 600 }, HOME, quiet, live(k)) as Extract<Shown, { kind: 'train' }>, true, phone);

// on a phone the sentence is one line, always (25-11, Àlex's video): nota.ts leaves out what does not fit, least needed
// first, so each part is its own piece with its priority (station 0, bus 1, countdown 2, «sense dades» 3); the dots stay text
test('on a phone, each part of the sentence is its own piece, with its priority', () => {
  const nota = atLive({ estat: 'sense' }, true)[0].match(/<span class="nota">(.*)<\/span><\/button>/)?.[1];
  assert.equal(nota, '<span data-p="2">en 3 min</span><span class="sep"> · </span><span data-p="3"><span class="gris">sense dades</span></span>');
});

// the split-flap board (23-12, the leap of the interface): the cells show when the train really leaves and arrives, in
// orange, as a station's board is corrected; the timetable's time goes beside them, struck by hand
test('a late train: its new times in the cells, the timetable’s one struck beside them with the countdown', () => {
  const late: Known = { estat: 'circula', retard: 25, parada: '71802' };
  assert.equal(read(atLive(late, false)[0]), 'R15 10:28 10:03 +25 min, en 28 min → 11:58');
  assert.match(atLive(late, false)[0], /class="t cells nv" id="dep"/);
  assert.match(atLive(late, false)[0], /<s>10:03<\/s>/);
  assert.equal(read(atLive(late, true)[0]), 'R15 10:28 → 11:58 10:03 · en 28 min');
  assert.equal(label(atLive(late, true)[0]), 'R15 de les 10:03, amb 25 min de retard, surt cap a les 10:28 i arriba a les 11:58. Veure el detall i comprar');
});

test('a cancelled train: struck and «cancel·lat», no countdown', () => {
  assert.equal(read(atLive({ estat: 'cancelat' }, false)[0]), 'R15 10:03 cancel·lat → 11:33');
  assert.equal(read(atLive({ estat: 'cancelat' }, true)[0]), 'R15 10:03 → 11:33 cancel·lat');
  assert.equal(label(atLive({ estat: 'cancelat' }, true)[0]), 'R15 de les 10:03, cancel·lat. Veure el detall i comprar');
});

test('no live data yet: in two words on a desktop and a phone (3A, Àlex 08-11), never as «on time»', () => {
  for(const k of [{ estat: 'sense' }, { estat: 'error' }] as Known[]){
    assert.equal(read(atLive(k, false)[0]), 'R15 10:03 el pròxim, en 3 min · sense dades → 11:33');
    assert.equal(read(atLive(k, true)[0]), 'R15 10:03 → 11:33 en 3 min · sense dades');
  }
});

test('on time, the row is the same as with no delay at all', () => {
  assert.deepEqual(atLive({ estat: 'circula', retard: 1, parada: '71802' }, false), board(at('2026-10-01', '10:00', HOME), true, false));
});

const GIRONA = '79300', TARRAGONA = '71500', PDG = '71802';
test('other towns and stations: the R11 to and from Girona, the AVE to Camp de Tarragona, from Passeig de Gràcia', () => {
  const girona = { ...HOME, town: GIRONA };
  assert.deepEqual(desk(girona, '2026-09-28', '10:00'), ['R11 10:16 el pròxim, en 16 min → 11:35', 'R11 11:16 després → 12:47']);
  assert.equal(at('2026-09-28', '10:00', girona).ruler.length, 23);   // the day's direct R11 trains, Sants → Girona
  assert.deepEqual(desk({ ...girona, dir: 'bcn' }, '2026-09-28', '10:00'), ['R11 10:19 el pròxim, en 19 min → 11:40', 'R11 11:09 després → 12:40']);
  assert.deepEqual(desk({ ...HOME, town: TARRAGONA }, '2026-09-28', '10:00'), ['R15 10:03 el pròxim, en 3 min → 11:12', 'R17 10:33 després → 11:42']);
  assert.deepEqual(desk({ ...HOME, town: TARRAGONA }, '2026-09-28', '11:50'), ['AV 12:00 el pròxim, en 10 min → 12:31 fins a Camp de Tarragona', 'R14 12:03 després → 13:12']);
  assert.deepEqual(desk({ ...HOME, station: PDG }, '2026-09-28', '10:00'), ['R15 10:56 el pròxim, en 56 min → 12:33', 'R14 11:56 després → 13:33']);
});

test('a fast train on the small row says its other station in the room the row has', () => {
  // the whole «fins a»/«des de» beside «després» ran over it (23-12)
  const hm = (n: number) => `${String(Math.floor(n/60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
  const second = (v: ViewState) => Array.from({ length: 60 }, (_, i) => desk(v, '2026-10-01', hm(420 + i*14))[1]).find(r => r?.startsWith('AV'));
  assert.match(second(HOME)!, /^AV \d\d:\d\d després → \d\d:\d\d a Camp de Tarragona$/);
  assert.match(second(BACK)!, /^AV \d\d:\d\d des de Camp de Tarragona → \d\d:\d\d$/);
});

test('a train picked that has already left says so where the next one would say «el pròxim»', () => {
  assert.deepEqual(desk({ ...HOME, useNow: false, minute: 543 }, '2026-10-01', '10:00'), ['R15 09:03 ja ha sortit → 10:33', 'AV 09:55 després → 10:26 a Camp de Tarragona']);
  // on a phone too, on the row's line under its times (C, Àlex 24-11): before, that line was left empty
  const v = at('2026-10-01', '10:00', { ...HOME, useNow: false, minute: 543 });
  assert.equal(read(board(v, true, true)[0]), 'R15 09:03 → 10:33 ja ha sortit');
});

// Renfe opens the day's list, not the train (src/buy.ts). The way there is the stub «Compra» (talons.ts, A3, Àlex 18-10):
// the time is only a time, on a desktop as on a phone (the hint that it could be pressed went with it, Àlex 18-10)
const links = (html: string) => (html.match(/href="https:\/\/venta\.renfe\.com[^"]*"/g) ?? []).length;
const noStub = (html: string) => html.replace(/<a class="talo.*?<\/a>/g, '');
test('the train shown is only its time: no row of the board links to Renfe', () => {
  for(const phone of [false, true]){
    const rows = board(at('2026-10-01', '10:00', HOME), true, phone).map(noStub);
    assert.equal(rows.map(links).reduce((a, b) => a + b), 0);
    assert.doesNotMatch(rows[0], /<a /);
    assert.match(rows[0], /id="dep"/);
  }
});
test('a cancelled or departed train shown has no Renfe link for the phone’s sheet', () => {
  assert.notEqual(at('2026-10-01', '10:00', HOME).trip.buy, '');
  assert.equal((shown({ date: '2026-10-01', min: 600 }, HOME, quiet, live({ estat: 'cancelat' })) as Extract<Shown, { kind: 'train' }>).trip.buy, '');
  assert.equal(at('2026-10-01', '10:00', { ...HOME, useNow: false, minute: 543 }).trip.buy, '');
});

test('tomorrow looked at («Demà»): the train shown says «demà» where today’s would say «el pròxim», the next one «després»', () => {
  const v: ViewState = { ...HOME, useNow: false, minute: 603, day: '2026-10-02' };
  assert.deepEqual(desk(v, '2026-10-01', '10:00'), ['R15 10:03 demà → 11:33', 'R15 11:03 després → 12:33']);
});

test('another date looked at («Dia»): the train shown says its weekday where tomorrow’s says «demà»', () => {
  const v: ViewState = { ...HOME, useNow: false, minute: 21 * 60 + 33, ave: false, day: '2026-10-04' };
  const rows = desk(v, '2026-10-01', '21:30');
  assert.match(rows[0], /^R15 21:33 diumenge → /);
  const s = at('2026-10-01', '21:30', v), html = board(s, true, true)[0];
  assert.match(html, /diumenge/);
  assert.doesNotMatch(html, /demà/);
});
