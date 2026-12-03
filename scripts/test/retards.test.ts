// the live delays (api/retards.ts): what the function makes of Renfe's two real-time feeds, with feeds of the
// test's own. `npm test`, no network
import { test } from 'node:test';
import assert from 'node:assert/strict';
import retards, { read, readAve, readFgc } from '../../api/retards.ts';
import avisos from '../../api/avisos.ts';

const NOW = Date.parse('2026-10-10T15:40:00Z'), S = (t: number) => String(Math.round(t / 1000));
const header = (at = NOW - 20e3) => ({ gtfsRealtimeVersion: '2.0', timestamp: S(at) });
// a running train as the feeds give it: its position (with its label) and its update, joined by tripId
const vehicle = (tripId: string, label: string, stopId = '71503') =>
  ({ id: `VP_${label}`, vehicle: { trip: { tripId }, position: { latitude: 41.1, longitude: 1.2 },
    currentStatus: 'IN_TRANSIT_TO', timestamp: S(NOW), stopId, vehicle: { id: label.split('-')[1], label } } });
const update = (tripId: string, delay: number, stopId = '71503') =>
  ({ id: `TUUPDATE_${tripId}`, tripUpdate: { trip: { tripId, scheduleRelationship: 'SCHEDULED' },
    stopTimeUpdate: [{ arrival: { delay, time: S(NOW + 300e3) }, stopId }], vehicle: { wheelchairAccessible: 'WHEELCHAIR_INACCESSIBLE' }, delay } });
const feeds = (updates: object[], vehicles: object[]) =>
  [{ header: header(), entity: updates }, { header: header(), entity: vehicles }] as const;

test('a running regional: its delay in whole minutes, under its train number, though the tripId carries another', () => {
  const [trips, vehicles] = feeds([update('5181S30503R15', 1500)], [vehicle('5181S30503R15', 'R15-17505')]);
  const a = read(trips, vehicles);
  assert.deepEqual(a.trens['17505'], { estat: 'circula', retard: 25, parada: '71503' });
});

test('every Rodalies line Capacasa shows (since 08-11 the R1, R2, R2 Nord, R2 Sud and R4 too), not a Madrid C5', () => {
  const [trips, vehicles] = feeds(
    [update('5181S15918R11', 120), update('5181S77644R4', 60), update('5181S28370R2S', 180), update('5181S28444R2N', 0), update('1081S12345C5', 60)],
    [vehicle('5181S15918R11', 'R11-15918'), vehicle('5181S77644R4', 'R4-77644'), vehicle('5181S28370R2S', 'R2S-28370'),
      vehicle('5181S28444R2N', 'R2N-28444-PLATF.(2)'), vehicle('1081S12345C5', 'C5-12345')]);
  const a = read(trips, vehicles);
  assert.deepEqual(Object.keys(a.trens).sort(), ['15918', '28370', '28444', '77644']);
  assert.deepEqual(a.trens['28444'], { estat: 'circula', retard: 0, parada: '71503', andana: '2' });
});

test('a train running early says so: a delay below zero', () => {
  const [trips, vehicles] = feeds([update('5181S15874R11', -120)], [vehicle('5181S15874R11', 'R11-15874')]);
  assert.equal(read(trips, vehicles).trens['15874']?.retard, -2);
});

test('the platform, when the label carries it', () => {
  const [trips, vehicles] = feeds([update('5181S17050R15', 0), update('5181S15035R15', 0)],
    [vehicle('5181S17050R15', 'R15-17050-PLATF.(13)'), vehicle('5181S15035R15', 'R15-15035')]);
  const { trens } = read(trips, vehicles);
  assert.equal(trens['17050']?.andana, '13');
  assert.equal('andana' in trens['15035']!, false);
});

test('read at the time of the older feed, so the page can tell an old answer', () => {
  const trips = { header: header(NOW - 20e3), entity: [] }, vehicles = { header: header(NOW - 90e3), entity: [] };
  assert.equal(read(trips, vehicles).llegit, new Date(NOW - 90e3).toISOString());
});

const cancel = (tripId: string) => ({ id: `TUCANCEL_${tripId}`, tripUpdate: { trip: { tripId, scheduleRelationship: 'CANCELED' } } });

test('a cancelled train is cancelled, never on time: with its position, under its train number', () => {
  const [trips, vehicles] = feeds([cancel('5181S30503R15')], [vehicle('5181S30503R15', 'R15-17505')]);
  assert.deepEqual(read(trips, vehicles, 'S').trens, { '17505': { estat: 'cancelat' } });
  assert.deepEqual(read(trips, vehicles, 'S').cancelats, []);
});

// a cancelled train does not run, so Renfe gives no position for it (02-11: 11 cancelled, none with a position). Its
// tripId is the Rodalies feed's trip_id, whose middle number is Rodalies' own: the page knows which train that is
test('a cancelled train without a position: by its Rodalies number, only Catalonia\'s lines and only today\'s', () => {
  const [trips, vehicles] = feeds([cancel('5181S16001R15'), cancel('5181S25468R11'), cancel('5105L25469R2N'), cancel('5181S28371R2S'),
    cancel('5182D15918R11'), cancel('SPECIAL_40_94297C1')], []);
  const a = read(trips, vehicles, 'S');   // Saturday's trips are «S»: Monday's (L) and Sunday's (D) are not today's trains
  assert.deepEqual(a.cancelats, ['16001', '25468', '28371']);
  assert.deepEqual(a.trens, {});
});

// the function as Vercel runs it, with Renfe answered by the test: `answers` says, per URL, how each ask goes
async function invoke(fn: { fetch(): Promise<Response> }, answers: (url: string, n: number) => Response | Error){
  const real = globalThis.fetch, asked = new Map<string, number>();
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = String(input), n = (asked.get(url) ?? 0) + 1;
    asked.set(url, n);
    const a = answers(url, n);
    if(a instanceof Error) throw a;
    return a;
  }) as typeof fetch;
  try { return { res: await fn.fetch(), asked }; } finally { globalThis.fetch = real; }
}
const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });

test('Renfe cutting a connection once is asked again: the page still gets its delays, not a 502', async () => {
  const [trips, vehicles] = feeds([update('5181S30503R15', 1500)], [vehicle('5181S30503R15', 'R15-17505')]);
  const { res, asked } = await invoke(retards, (url, n) => url.includes('vehicle') ? (n === 1 ? new TypeError('fetch failed') : json(vehicles)) : json(trips));
  assert.equal(res.status, 200);
  assert.equal(((await res.json()) as { trens: Record<string, unknown> }).trens['17505'] !== undefined, true);
  assert.equal(asked.get('https://gtfsrt.renfe.com/vehicle_positions.json'), 2);
});

test('Renfe down: still a 502, after asking twice and no more', async () => {
  const { res, asked } = await invoke(retards, () => new TypeError('fetch failed'));
  assert.equal(res.status, 502);
  assert.deepEqual([...asked].filter(([url]) => url.includes('renfe')).map(([, n]) => n), [2, 2, 2]);
});

// while Renfe or the Generalitat fail, the CDN goes on giving its last good answer for a while instead of the error;
// the page already drops an answer older than it can trust (3 min the delays, 30 min the notices)
const staleIfError = (res: Response) => Number(/stale-if-error=(\d+)/.exec(res.headers.get('Vercel-CDN-Cache-Control') ?? '')?.[1] ?? 0);

test('the CDN keeps the last delays for 2 minutes when Renfe fails', async () => {
  const [trips, vehicles] = feeds([], []);
  const { res } = await invoke(retards, url => json(url.includes('vehicle') ? vehicles : trips));
  assert.equal(staleIfError(res), 120);
});

test('the CDN keeps the last notices for 10 minutes when the Generalitat fails', async () => {
  const { res } = await invoke(avisos, () => new Response('<rss><channel></channel></rss>'));
  assert.equal(staleIfError(res), 600);
});

test('the notices of every line Capacasa shows, the R2 Nord and R2 Sud under the Generalitat\'s own names (08-11)', async () => {
  const { res, asked } = await invoke(avisos, () => new Response('<rss><channel></channel></rss>'));
  const feeds = [...asked.keys()].map(u => u.match(/rss_(\w+?)_ca_ES/)?.[1]).sort();
  assert.deepEqual(feeds, ['r1', 'r11', 'r13', 'r14', 'r15', 'r16', 'r17', 'r2', 'r2_nord', 'r2_sud', 'r4']);
  assert.deepEqual(Object.keys((await res.json()).linies).sort(), ['R1', 'R11', 'R13', 'R14', 'R15', 'R16', 'R17', 'R2', 'R2N', 'R2S', 'R4']);
});

// the AVE (04-11, Àlex: option A): Renfe gives its delay in another feed, the long-distance one, whose tripId is the
// train number, one digit and the day («0307312026-11-05» is the 03073 of the 5th)
const ld = (entity: object[], at = NOW - 20e3) => ({ header: header(at), entity });
const ldUpdate = (tripId: string, delay: number, stopId = '04104') =>
  ({ id: `TUUPDATE_${tripId}`, tripUpdate: { trip: { tripId, scheduleRelationship: 'SCHEDULED' },
    stopTimeUpdate: [{ arrival: { delay, time: S(NOW + 300e3) }, stopId }], delay } });

test('an AVE running late: its delay in whole minutes under its number, today\'s only', () => {
  const a = readAve(ld([ldUpdate('0307312026-11-05', 720), ldUpdate('0309112026-11-04', 300)]), '2026-11-05');
  assert.deepEqual(a, { '03073': { estat: 'circula', retard: 12, parada: '04104' } });
});

test('a cancelled AVE is cancelled', () => {
  const a = readAve(ld([cancel('0330112026-11-04')]), '2026-11-04');
  assert.deepEqual(a, { '03301': { estat: 'cancelat' } });
});

// the feed gives one train several times: one per digit after the number, and now and then twice with two delays
// (04-11, 07:22: the 03062 with +4 and with +11 min). The smaller one is kept: the page then tells a traveller to be
// at the station sooner, never too late to catch it. A copy that runs beats one that is cancelled
test('the same AVE given several times: the smaller delay, and running over cancelled', () => {
  const a = readAve(ld([ldUpdate('0306212026-11-04', 660), ldUpdate('0306212026-11-04', 240), ldUpdate('0306222026-11-04', 660),
    cancel('0366212026-11-04'), ldUpdate('0366222026-11-04', 480, '71801')]), '2026-11-04');
  assert.deepEqual(a, { '03062': { estat: 'circula', retard: 4, parada: '04104' }, '03662': { estat: 'circula', retard: 8, parada: '71801' } });
});

const madridToday = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date());

test('the function answers the AVE beside the regionals, from the long-distance feed', async () => {
  const [trips, vehicles] = feeds([], []);
  const { res } = await invoke(retards, url => json(url.includes('_LD') ? ld([ldUpdate(`030731${madridToday}`, 720)])
    : url.includes('vehicle') ? vehicles : trips));
  assert.equal(res.status, 200);
  assert.deepEqual(((await res.json()) as { ave: unknown }).ave, { '03073': { estat: 'circula', retard: 12, parada: '04104' } });
});

// the long-distance feed failing says nothing of the regionals: they are answered, and the AVE is unknown (null),
// never «not running»
test('the long-distance feed down: the regionals still answered, the AVE unknown', async () => {
  const [trips, vehicles] = feeds([update('5181S30503R15', 1500)], [vehicle('5181S30503R15', 'R15-17505')]);
  const { res } = await invoke(retards, url => url.includes('_LD') ? new TypeError('fetch failed') : json(url.includes('vehicle') ? vehicles : trips));
  assert.equal(res.status, 200);
  const a = (await res.json()) as { trens: Record<string, unknown>, ave: unknown };
  assert.equal(a.trens['17505'] !== undefined, true);
  assert.equal(a.ave, null);
});

// FGC (03-12): its trip updates come as protocol buffers (FGC's open data portal, CC BY 4.0) and carry no delay, only
// the time each next stop is expected, by FGC's own trip_id, the one data/fgc.json keeps as `n`. A tiny encoder of
// the test's own writes such a feed
const varint = (n: number): number[] => { const b: number[] = []; do { let c = n % 128; n = Math.floor(n / 128); if(n) c |= 128; b.push(c); } while(n); return b; };
const field = (f: number, v: number | string | number[]): number[] => typeof v === 'number' ? [...varint(f * 8), ...varint(v)]
  : (b => [...varint(f * 8 + 2), ...varint(b.length), ...b])(typeof v === 'string' ? [...new TextEncoder().encode(v)] : v);
// a stop the train is expected at `at` (Madrid, «2026-12-03T08:13:30») and leaves 30 s later; its platform after the station («FN1»)
const madrid = (at: string) => Date.parse(at + '+01:00') / 1000;
const stu = (stop: string, at: string) => field(2, [...field(2, [...field(2, madrid(at))]), ...field(3, [...field(2, madrid(at) + 30)]), ...field(4, stop)]);
const fgcTrip = (id: string, date: string, stops: number[][], cancelled = false) => field(2, [...field(1, `S|${date}|${id}`),
  ...field(3, [...field(1, [...field(1, id), ...field(3, date), ...(cancelled ? field(4, 3) : [])]), ...stops.flat()])]);
const fgcFeed = (trips: number[][], at = madrid('2026-12-03T08:12:00')) => new Uint8Array([...field(1, [...field(1, '1.0'), ...field(3, at)]), ...trips.flat()]);

test('an FGC train: where it is going next and when, in minutes of its day, by its trip_id; today\'s only', () => {
  const feed = fgcFeed([fgcTrip('6c4b|6a2d', '20261203', [stu('FN1', '2026-12-03T08:13:30'), stu('TR1', '2026-12-03T08:17:30')]),
    fgcTrip('6c4b|0000', '20261202', [stu('FN1', '2026-12-03T08:13:30')]),
    fgcTrip('625c|6020', '20261203', [stu('PE1', '2026-12-04T00:30:00')])]);
  const a = readFgc(feed, '2026-12-03');
  assert.deepEqual(a.trens, { '6c4b|6a2d': { estat: 'circula', parada: 'FN', hora: 494 }, '625c|6020': { estat: 'circula', parada: 'PE', hora: 1470.5 } });
  assert.equal(a.llegit, '2026-12-03T07:12:00.000Z');
});

test('a cancelled FGC train is cancelled', () => {
  assert.deepEqual(readFgc(fgcFeed([fgcTrip('6c4b|6a2d', '20261203', [], true)]), '2026-12-03').trens, { '6c4b|6a2d': { estat: 'cancelat' } });
});

test('the function answers FGC beside Renfe; FGC down or its feed old, FGC unknown and Renfe still answered', async () => {
  const [trips, vehicles] = feeds([update('5181S30503R15', 1500)], [vehicle('5181S30503R15', 'R15-17505')]);
  const pb = (b: Uint8Array) => new Response(b, { headers: { 'Content-Type': 'application/octet-stream' } });
  const today = madridToday.replaceAll('-', '');
  const up = await invoke(retards, url => url.includes('fgc.cat') ? pb(fgcFeed([fgcTrip('6c4b|6a2d', today, [stu('FN1', madridToday + 'T08:13:30')])], Math.floor(Date.now() / 1000)))
    : url.includes('_LD') ? json(ld([])) : json(url.includes('vehicle') ? vehicles : trips));
  assert.deepEqual(((await up.res.json()) as { fgc: unknown }).fgc, { '6c4b|6a2d': { estat: 'circula', parada: 'FN', hora: 494 } });
  const down = await invoke(retards, url => url.includes('fgc.cat') ? new TypeError('fetch failed')
    : url.includes('_LD') ? json(ld([])) : json(url.includes('vehicle') ? vehicles : trips));
  assert.equal(down.res.status, 200);
  const a = (await down.res.json()) as { trens: Record<string, unknown>, fgc: unknown };
  assert.equal(a.trens['17505'] !== undefined, true);
  assert.equal(a.fgc, null);
  const old = await invoke(retards, url => url.includes('fgc.cat') ? pb(fgcFeed([], Math.floor(Date.now() / 1000) - 200))
    : url.includes('_LD') ? json(ld([])) : json(url.includes('vehicle') ? vehicles : trips));
  assert.equal(((await old.res.json()) as { fgc: unknown }).fgc, null);
});

test('FGC\'s file moved: the dataset names the new one', async () => {
  const [trips, vehicles] = feeds([], []);
  const pb = new Response(fgcFeed([], Math.floor(Date.now() / 1000)));
  const { res } = await invoke(retards, url => url.includes('/files/735985') ? new Response('', { status: 404 })
    : url.includes('/records') ? json({ results: [{ file: { url: 'https://dadesobertes.fgc.cat/new.pb' } }] })
    : url.endsWith('/new.pb') ? pb : url.includes('_LD') ? json(ld([])) : json(url.includes('vehicle') ? vehicles : trips));
  assert.deepEqual(((await res.json()) as { fgc: unknown }).fgc, {});
});
