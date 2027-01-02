// which train the hero shows (src/shown.ts), against the frozen timetable (scripts/baseline/red.json, 28-09 to 11-10
// of 2026). `npm test`, in a second, no browser: check.py keeps the look, these keep the rules
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shown, tomorrowAt, looked, pickable, type Shown } from '../../src/shown.ts';
import type { ViewState } from '../../src/state.ts';
import type { Known } from '../../src/retards.ts';
import { GROUPS } from '../../src/towns.ts';

const REUS = '71400', SANTS = '71801', FRANCA = '79400', GIRONA = '79300';
const HOME: ViewState = { dir: 'casa', useNow: true, minute: null, day: null, ave: false, town: REUS, station: SANTS };
const BACK: ViewState = { ...HOME, dir: 'bcn' };
// no notices known yet
const quiet = { line: () => undefined, read: () => null };
const at = (date: string, hm: string, v: ViewState): Shown => { const [h, m] = hm.split(':').map(Number); return shown({ date, min: h * 60 + m }, v, quiet); };
const train = (s: Shown) => { assert.equal(s.kind, 'train'); return s as Extract<Shown, { kind: 'train' }>; };
const rows = (s: Shown) => train(s).rows.map(r => `${r.line} ${r.dep} ${r.big ? 'big' : ''}${r.until}${r.morrow ? 'demà' : ''}`);

test('a weekday morning, Sants → Reus: the next regional big, with its countdown, and the one after it', () => {
  const s = train(at('2026-10-01', '10:00', HOME));
  assert.deepEqual(rows(s), ['R15 603 big3 min', 'R15 663 ']);
  assert.equal(s.say, 'Pròxim tren: 10:03, de Sants a Reus; arriba a les 11:33.');
  assert.equal(s.label, '');
  assert.equal(s.note, '');
  assert.equal(s.knob, 603);
  assert.equal(s.valuetext, 'tren de les 10:03');
  assert.equal(s.light, 600);
  assert.equal(s.day, '2026-10-01');
  assert.deepEqual(s.lines, ['R15']);
  assert.equal(s.trip.when, 'Surt en 3 min');
  assert.equal(s.trip.home, 'Agafo l’R15 de les 10:03 a Sants. Arribo a Reus a les 11:33.');
  assert.equal(s.ruler.filter(m => m.on).length, 1);
});

test('Reus → Sants at night: today’s last AVE first, then tomorrow’s first regional with «demà»', () => {
  const s = train(at('2026-10-01', '21:30', BACK));
  assert.equal(s.label, '');
  assert.deepEqual(rows(s), ['AV 1337 big47 min', 'R15 336 demà']);
  assert.equal(s.ave, true);
  assert.equal(s.say, 'Pròxim tren: 22:17, AV de Camp de Tarragona a Barcelona Sants; arriba a les 22:59.');
  assert.equal(s.trip.ave, 'Aquest tren no surt de Reus: surt de Camp de Tarragona.');
  assert.deepEqual(s.trip.news, { kind: 'none', line: 'AV' });
  // the AVE has no notices: only the regional's line goes to the stamp
  assert.deepEqual(s.lines, ['R15']);
  assert.equal(s.day, '2026-10-01');
});

test('today’s last regional, no AVE after it: the board still has two trips, tomorrow’s first with «demà»', () => {
  const s = train(at('2026-10-01', '21:45', HOME));
  assert.equal(s.label, '');
  assert.equal(rows(s).length, 2);
  assert.equal(rows(s)[0], 'R15 1323 big18 min');
  const r = s.rows[1];
  assert.equal(r.morrow, 'demà');
  assert.equal(r.day, '2026-10-02');
  assert.ok(r.dep < 12 * 60, 'tomorrow’s first train, in the morning');
  // the train shown is still today’s: its day, countdown and ruler mark
  assert.equal(s.day, '2026-10-01');
  assert.equal(s.knob, 1323);
});

test('every town, both ways, every hour of the evening: two trips on the board while today’s train is shown', () => {
  const short: string[] = [];
  for(const town of new Set(GROUPS.flatMap(g => g.towns.map(t => t.id))))
    for(const dir of ['casa', 'bcn'] as const)
      for(let h = 17; h <= 23; h++){
        const s = at('2026-10-01', `${h}:30`, { ...HOME, town, dir });
        if(s.kind === 'train' && s.day === '2026-10-01' && s.rows.length < 2) short.push(`${town} ${dir} ${h}:30`);
      }
  assert.deepEqual(short, []);
});

test('nothing left today: tomorrow’s first trains, the ruler stands on now', () => {
  const s = train(at('2026-10-01', '23:10', BACK));
  // the board says it on the train itself (23-12): no sentence over it while there is a train
  assert.equal(s.label, '');
  assert.deepEqual(rows(s), ['R15 336 bigdemà', 'R15 366 ']);
  assert.equal(s.knob, null);
  assert.equal(s.valuetext, 'avui ja no queden trens');
  assert.equal(s.day, '2026-10-02');
  assert.equal(s.light, 336);
  assert.equal(s.trip.when, 'Demà');
  assert.match(s.trip.home, /^Demà agafo /);
  assert.match(s.buy, /FechaIdaSel=02%2F10%2F2026/);
  assert.ok(s.ruler.every(m => !m.on));
});

test('a train picked on the ruler: the AVE when the AVE was picked, the regional otherwise', () => {
  const ave = train(at('2026-10-01', '10:00', { ...BACK, useNow: false, minute: 1337, ave: true }));
  assert.equal(ave.ave, true);
  assert.equal(ave.say.startsWith('Tren triat: 22:17, AV '), true);
  assert.equal(ave.rows[0].until, '12 h 17 min');            // away from now too: how long it is until the train chosen (23-12)
  assert.equal(ave.rows[0].next, false);
  const reg = train(at('2026-10-01', '10:00', { ...HOME, useNow: false, minute: 663 }));
  assert.deepEqual(rows(reg), ['R15 663 big1 h 3 min', 'AV 720 ']);  // the one after it can be the AVE
  assert.equal(reg.light, 663);
});

test('a day past the timetable borrows one of its kind and says it is approximate', () => {
  const s = train(at('2026-10-20', '10:00', HOME));
  assert.equal(s.note, 'Horari aproximat: avui encara no hi ha horari oficial.');
  assert.equal(s.rows[0].dep, 603);
});

test('no direct train from França to Girona: the board names the stations that have one', () => {
  const s = at('2026-10-01', '10:00', { ...HOME, town: GIRONA, station: FRANCA });
  assert.equal(s.kind, 'none');
  assert.equal(s.label, 'Des de França no hi ha tren directe a Girona. Surt de Sants o de Passeig de Gràcia.');
  assert.equal(s.say, s.label);
  assert.equal(s.knob, 600);
  assert.equal(s.valuetext, 'sense tren directe avui ni demà');
  const back = at('2026-10-01', '10:00', { ...BACK, town: GIRONA, station: FRANCA });
  assert.equal(back.label, 'De Girona no hi ha tren directe a França. Va a Sants o a Passeig de Gràcia.');
});

test('a screen reader hears the train once: the key holds while the countdown runs, and moves with the train', () => {
  const a = at('2026-10-01', '09:58', HOME), b = at('2026-10-01', '10:00', HOME), c = at('2026-10-01', '10:02', HOME);
  assert.equal(a.key, b.key);
  assert.notEqual(b.key, c.key);                             // 10:03 is gone two minutes before it leaves
  assert.notEqual(at('2026-10-01', '10:00', BACK).key, b.key);
  assert.notEqual(at('2026-10-01', '10:00', { ...HOME, station: '71802' }).key, b.key);
});

test('what the sheet says of the line follows the notices: pending, a notice, none, unknown', () => {
  const news = (line: () => unknown, read: string | null) => train(shown({ date: '2026-10-01', min: 600 }, HOME, { line: line as never, read: () => read })).trip.news;
  assert.deepEqual(news(() => undefined, null), { kind: 'pending', line: 'R15' });
  assert.deepEqual(news(() => ({ estat: 'avis', text: 'Per carretera', publicat: null }), '2026-10-01T08:00:00Z'),
    { kind: 'avis', line: 'R15', text: 'Per carretera', read: '2026-10-01T08:00:00Z' });
  assert.deepEqual(news(() => ({ estat: 'normal' }), '2026-10-01T08:00:00Z'), { kind: 'normal', line: 'R15', read: '2026-10-01T08:00:00Z' });
  assert.deepEqual(news(() => ({ estat: 'error' }), null), { kind: 'error', line: 'R15' });
});

test('a trip of tomorrow picked on the board stays tomorrow’s: its own day, never today’s train at that hour', () => {
  // 21:30, Reus → Sants: today's last AVE, then tomorrow's first regional; the second row is tomorrow's
  assert.deepEqual(train(at('2026-10-01', '21:30', BACK)).rows.map(r => r.day), ['2026-10-01', '2026-10-02']);
  const s = train(at('2026-10-01', '21:30', { ...BACK, useNow: false, minute: 336, day: '2026-10-02' }));
  assert.deepEqual(rows(s), ['R15 336 bigdemà', 'R15 366 ']);
  assert.equal(s.day, '2026-10-02');
  assert.equal(s.trip.when, 'Demà');
  assert.match(s.trip.home, /^Demà agafo /);
  assert.match(s.buy, /FechaIdaSel=02%2F10%2F2026/);
  assert.equal(s.say, 'Tren triat, demà: 05:36, de Reus a Barcelona Sants; arriba a les 07:07.');
  assert.equal(s.valuetext, 'tren de demà de les 05:36');
  assert.equal(s.light, 336);
  // 23:10, nothing left today: the second of tomorrow's trips becomes the big one, still tomorrow's
  const t = train(at('2026-10-01', '23:10', { ...BACK, useNow: false, minute: 366, day: '2026-10-02' }));
  assert.equal(rows(t)[0], 'R15 366 bigdemà');
  assert.ok(t.rows.every(r => r.day === '2026-10-02'));
  // past midnight that day is today: the same train, chosen as any other of today's
  const u = train(at('2026-10-02', '00:10', { ...BACK, useNow: false, minute: 336, day: '2026-10-02' }));
  assert.equal(u.say, 'Tren triat: 05:36, de Reus a Barcelona Sants; arriba a les 07:07.');
  assert.equal(u.knob, 336);
  assert.equal(u.tomorrow, false);
});

// «Avui · Demà» (B3, Àlex 15-10): two calendar sheets over the ruler. Tomorrow's trains are a day of their own: the
// ruler is tomorrow's, its knob on the train shown, «ara» has no place on it and no label is needed (the sheet says it)
test('tomorrow looked at: the ruler holds tomorrow’s trains, the knob on the train shown', () => {
  const today = train(at('2026-10-01', '21:30', BACK)), s = train(at('2026-10-01', '21:30', { ...BACK, useNow: false, minute: 336, day: '2026-10-02' }));
  assert.equal(today.tomorrow, false);
  assert.equal(s.tomorrow, true);
  assert.equal(s.label, '');
  assert.equal(s.knob, 336);
  assert.deepEqual(s.ruler.filter(m => m.on).map(m => m.dep), [336]);
  assert.equal(s.ruler[0].dep, 336);                         // tomorrow's first train, not today's
});

test('the «Demà» sheet lands on tomorrow’s train at this time of day, or the last one late at night', () => {
  const now = (hm: string) => { const [h, m] = hm.split(':').map(Number); return { date: '2026-10-01', min: h * 60 + m }; };
  assert.deepEqual(tomorrowAt(now('10:00'), HOME), { minute: 603, ave: false, day: '2026-10-02' });
  const late = tomorrowAt(now('23:50'), HOME), last = train(at('2026-10-01', '23:50', { ...HOME, useNow: false, ...late }));
  assert.equal(late.day, '2026-10-02');
  assert.equal(last.ruler[last.ruler.length - 1].on, true);
  // in Baix Camp the AVE counts like any other train: the first to leave from that time on
  const ave = tomorrowAt(now('18:35'), HOME);
  assert.equal(train(at('2026-10-01', '18:35', { ...HOME, useNow: false, ...ave })).rows[0].dep, ave.minute);
});

// where the train shown is now, by the timetable (the wagon on its route, «Ara entre …» in a phone's sheet)
const PICKED: ViewState = { ...HOME, useNow: false, minute: 543 };

test('a train on its way: how far along it is and the two stops it is between', () => {
  const s = train(at('2026-10-01', '10:00', PICKED));
  assert.equal(s.rows[0].dep, 543);
  assert.ok(s.where);
  assert.equal(s.where.at.toFixed(4), ((600 - 543) / 90).toFixed(4));
  assert.equal(s.where.words, 'Ara entre Torredembarra i Altafulla');
});

test('a train standing at one of its stops: «Ara a …»', () => {
  assert.equal(train(at('2026-10-01', '09:58', PICKED)).where?.words, 'Ara a Torredembarra');
});

test('no wagon for a train not on its way: still to leave, already arrived, or tomorrow’s', () => {
  assert.equal(train(at('2026-10-01', '10:00', HOME)).where, null);
  assert.equal(train(at('2026-10-01', '10:33', PICKED)).where, null);
  assert.equal(train(at('2026-10-01', '23:10', BACK)).where, null);
});

// the live delay of the train shown (Renfe's real-time feed, src/retards.ts): a fake of what the page knows of each
// train by its number. Sants → Reus at 10:00 on 01-10, the big train is the R15 15005 (Sants 10:03, Reus 11:33), and
// the one after it the 15007 (11:03)
const live = (trens: Record<string, Known>, fallback?: Known) => ({ train: (n: string) => trens[n] ?? fallback });
const atLive = (hm: string, v: ViewState, r: ReturnType<typeof live>): Shown => { const [h, m] = hm.split(':').map(Number); return shown({ date: '2026-10-01', min: h * 60 + m }, v, quiet, r); };
const LATE = (min: number, parada = '71802'): Known => ({ estat: 'circula', retard: min, parada });

test('a late train: its new times and the countdown to the new departure', () => {
  const s = train(atLive('10:00', HOME, live({ '15005': LATE(25) })));
  assert.deepEqual(s.rows[0].live, { kind: 'late', min: 25, dep: 628, arr: 718 });
  assert.equal(s.rows[0].until, '28 min');
  assert.equal(s.rows[1].live, undefined);
  assert.equal(s.trip.when, 'Surt en 28 min');
  assert.equal(s.say, 'Pròxim tren: 10:03, de Sants a Reus, amb 25 min de retard: surt cap a les 10:28; arriba a les 11:58.');
});

test('on time says nothing: a minute late is on time, and so is early', () => {
  for(const min of [0, 1, -2]){
    const s = train(atLive('10:00', HOME, live({ '15005': LATE(min) })));
    assert.equal(s.rows[0].live, undefined, String(min));
    assert.equal(s.rows[0].until, '3 min');
  }
});

test('no delay for a train that is not today’s: tomorrow’s first ones carry their numbers, not their delay', () => {
  const s = train(atLive('23:10', BACK, live({}, LATE(25))));
  assert.equal(s.rows[0].live, undefined);
});

test('a train due within the hour that is not in the feed yet, or no answer from Renfe: «no live data yet»', () => {
  for(const k of [{ estat: 'sense' }, { estat: 'error' }] as Known[])
    assert.deepEqual(train(atLive('10:00', HOME, live({}, k))).rows[0].live, { kind: 'unknown' }, k.estat);
  // before the first answer nothing is said, so the page does not blink «no data» as it loads
  assert.equal(train(atLive('10:00', HOME, live({}))).rows[0].live, undefined);
  // further than an hour away nothing is expected: a train enters the feed only once it runs
  const picked = train(atLive('10:00', { ...HOME, useNow: false, minute: 663 }, live({}, { estat: 'sense' })));
  assert.equal(picked.rows[0].dep, 663);
  assert.equal(picked.rows[0].live, undefined);
});

test('a cancelled train is said so', () => {
  const s = train(atLive('10:00', HOME, live({ '15005': { estat: 'cancelat' } })));
  assert.deepEqual(s.rows[0].live, { kind: 'cancel' });
  assert.equal(s.trip.when, 'Cancel·lat');
  assert.equal(s.say, 'Pròxim tren: 10:03, de Sants a Reus, cancel·lat.');
});

test('a late train still to reach your station stays the next one after its time has gone', () => {
  // 10:10: the 10:03 runs 25 min late and has not reached Sants yet (its next stop is Passeig de Gràcia)
  const s = train(atLive('10:10', HOME, live({ '15005': LATE(25) })));
  assert.deepEqual(rows(s), ['R15 603 big18 min', 'R15 663 ']);
  assert.equal(s.ruler.filter(m => m.on)[0]?.dep, 603);
  // nor has it left: the board says «el pròxim», never «ja ha sortit»
  assert.equal(s.rows[0].gone, false);
  assert.equal(train(atLive('10:10', { ...HOME, useNow: false, minute: 603 }, live({ '15005': LATE(25) }))).rows[0].gone, false);
  // once past Sants (its next stop is further on), it has gone: the next one is the 11:03
  assert.deepEqual(rows(train(atLive('10:10', HOME, live({ '15005': LATE(25, '71700') })))), ['R15 663 big53 min', 'AV 720 ']);
  // and without live data the timetable decides, as before
  assert.deepEqual(rows(train(atLive('10:10', HOME, live({})))), ['R15 663 big53 min', 'AV 720 ']);
});

test('the screen reader hears it once when a delay appears, not at every new minute of it', () => {
  const a = train(atLive('10:00', HOME, live({ '15005': LATE(25) }))), b = train(atLive('10:00', HOME, live({ '15005': LATE(27) })));
  assert.notEqual(a.key, train(atLive('10:00', HOME, live({}))).key);
  assert.equal(a.key, b.key);
});

test('a late train’s wagon goes by its delay: still at the platform, no wagon yet', () => {
  assert.equal(train(atLive('10:10', HOME, live({ '15005': LATE(25) }))).where, null);
});

test('the message for home names the train by its time and says the arrival its delay gives', () => {
  assert.equal(train(atLive('10:00', HOME, live({ '15005': LATE(25) }))).trip.home, 'Agafo l’R15 de les 10:03 a Sants. Arribo a Reus a les 11:58.');
});

// the AVE as the regionals (04-11, Àlex: option A): Reus → Sants at 21:30 on 01-10, the big train is the AVE 03941
// (Camp de Tarragona 22:17, Sants 22:59)
test('a late AVE: its new times, as a regional\'s', () => {
  const s = train(atLive('21:30', BACK, live({ '03941': LATE(12, '04104') })));
  assert.equal(s.ave, true);
  assert.deepEqual(s.rows[0].live, { kind: 'late', min: 12, dep: 1349, arr: 1391 });
});

test('an AVE due within the hour that Renfe says nothing of: «no live data yet», never on time', () => {
  for(const k of [{ estat: 'error' }, { estat: 'sense' }] as Known[])
    assert.deepEqual(train(atLive('21:30', BACK, live({}, k))).rows[0].live, { kind: 'unknown' }, k.estat);
});

test('a train shown that has already left says so on the board, on its way or arrived; the next one never does', () => {
  assert.deepEqual(train(at('2026-10-01', '10:00', PICKED)).rows.map(r => r.gone), [true, false]);
  assert.equal(train(at('2026-10-01', '10:33', PICKED)).rows[0].gone, true);
  assert.equal(train(at('2026-10-01', '09:00', PICKED)).rows[0].gone, false);
  assert.equal(train(at('2026-10-01', '10:00', HOME)).rows[0].gone, false);
  assert.equal(train(at('2026-10-01', '23:10', BACK)).rows[0].gone, false);
});

// «avui · demà» says the day of the train shown (Àlex 19-10): at night, once the board has moved on to tomorrow's
// first trains, «demà» is the one pressed, not «avui»; today's last AVE is still today's
test('the day sheet pressed is the day of the train shown', () => {
  assert.equal(looked(at('2026-10-01', '10:00', HOME), '2026-10-01'), 'avui');
  assert.equal(looked(at('2026-10-01', '23:30', HOME), '2026-10-01'), 'dia');
  assert.equal(looked(at('2026-10-01', '21:30', BACK), '2026-10-01'), 'avui');
  assert.equal(looked(at('2026-10-01', '10:00', { ...HOME, useNow: false, minute: 603, day: '2026-10-02' }), '2026-10-01'), 'dia');
});

// «Recorda» (04-11, Àlex: option A): the train shown into the visitor's calendar, with an alarm 15 min before it leaves
const reminded = (s: Shown) => {
  const r = train(s).remind;
  return r && Object.fromEntries(new URL(r, 'https://capacasa.alope.dev').searchParams);
};

test('«Recorda» writes the train shown, with its stations as the sheet names them', () => {
  assert.deepEqual(reminded(at('2026-10-01', '10:00', { ...HOME, useNow: false, minute: 663 })),
    { d: '2026-10-01', s: '663', a: '753', l: 'R15', o: 'Sants', x: 'Reus' });
  const s = train(at('2026-10-01', '10:00', { ...HOME, useNow: false, minute: 663 }));
  assert.equal(s.trip.remind, s.remind);                         // the phone's sheet has the same
  // the AVE ends at Camp de Tarragona; tomorrow's first train is tomorrow's
  assert.deepEqual(reminded(at('2026-10-01', '21:30', BACK)), { d: '2026-10-01', s: '1337', a: '1379', l: 'AV', o: 'Camp de Tarragona', x: 'Sants' });
  assert.equal(reminded(at('2026-10-01', '23:10', BACK))?.d, '2026-10-02');
});

const TEN03: ViewState = { ...HOME, useNow: false, minute: 603 };   // the R15 15005, picked
test('no «Recorda» for a train leaving in under 15 min (the alarm would come late), gone or cancelled', () => {
  assert.equal(train(at('2026-10-01', '10:00', HOME)).remind, '');                                   // in 3 min
  assert.equal(train(at('2026-10-01', '10:00', { ...HOME, useNow: false, minute: 543 })).remind, ''); // gone
  assert.equal(train(atLive('09:30', TEN03, live({ '15005': { estat: 'cancelat' } }))).remind, '');
  assert.notEqual(train(at('2026-10-01', '09:40', HOME)).remind, '');                                // the 09:55 AVE, in 15 min
  assert.equal(train(at('2026-10-01', '09:41', HOME)).remind, '');
});

test('a late train is reminded at the time it now leaves and arrives', () => {
  assert.deepEqual(reminded(atLive('09:30', TEN03, live({ '15005': LATE(25) }))), { d: '2026-10-01', s: '628', a: '718', l: 'R15', o: 'Sants', x: 'Reus' });
});

// «Dia» (22-11): the days that can be looked at are those with a timetable, from tomorrow to the last one the data
// covers (the frozen one ends on 11-10); a day without a direct train in this direction says so, so it is never
// offered as if it had one (a Rodalies town before its trains have arrived has none yet)
test('«dia» offers tomorrow to the last day with a timetable, and says which days have a train', () => {
  const days = pickable({ date: '2026-10-01', min: 600 }, HOME);
  assert.deepEqual(days.map(d => d.day), ['2026-10-02', '2026-10-03', '2026-10-04', '2026-10-05', '2026-10-06', '2026-10-07', '2026-10-08', '2026-10-09', '2026-10-10', '2026-10-11']);
  assert.ok(days.every(d => d.trains));
  assert.ok(pickable({ date: '2026-10-01', min: 600 }, { ...HOME, town: '79500' }).every(d => !d.trains));
  assert.deepEqual(pickable({ date: '2026-10-11', min: 600 }, HOME), []);
});

test('another date looked at says its weekday where tomorrow says «demà»', () => {
  const v: ViewState = { ...HOME, useNow: false, minute: 21 * 60 + 33, ave: false, day: '2026-10-04' };
  const s = train(at('2026-10-01', '21:30', v));
  assert.equal(s.rows[0].morrow, 'diumenge');
  assert.equal(s.trip.when, 'Diumenge');
  assert.match(s.trip.home, /^Diumenge agafo l’R15 de les 21:33 a Sants\./);
  assert.match(s.say, /^Tren triat, diumenge 4 d’octubre: 21:33/);
  assert.equal(s.valuetext, 'tren de diumenge de les 21:33');
  // tomorrow keeps its word
  const t = train(at('2026-10-01', '21:30', { ...v, day: '2026-10-02', minute: 336 }));
  assert.equal(t.trip.when, 'Demà');
});

// the ticket's price (src/preus.ts), from the frozen prices (scripts/baseline/preus.json, read on 01-10)
test('the train shown carries its ticket’s price: a regional’s, exact; a fast train’s, variable', () => {
  const s = train(at('2026-10-01', '10:00', HOME));
  assert.deepEqual(s.price, { euros: 10.2 });
  assert.deepEqual(s.trip.price, { euros: 10.2 });
  const ave = train(at('2026-10-01', '21:30', BACK));
  assert.equal(ave.ave, true);
  assert.deepEqual(ave.price, { variable: true });
});

test('a train with nothing to buy has no price: gone, or with no price read', () => {
  const v: ViewState = { ...HOME, useNow: false, minute: 9 * 60 + 3 };
  const gone = train(at('2026-10-01', '10:00', v));
  assert.equal(gone.buy, '');
  assert.equal(gone.price, null);
  const lleida = train(at('2026-10-01', '10:00', { ...HOME, town: '78400' }));
  assert.equal(lleida.price, null);
});
