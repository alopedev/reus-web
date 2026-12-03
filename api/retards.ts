// the live delays (10-10, Àlex: «retard en directe»): Renfe publishes where its Cercanías trains are and how late they
// run, Rodalies de Catalunya included, in two GTFS-RT feeds refreshed every 20 s (CC BY 4.0), but without CORS, so the
// page cannot read them itself. This function reads both and answers, per train number, how late a running regional
// is. The only place that knows the URLs
// the regionals, and since 08-11 every other Rodalies line (the site serves anyone who lives in Catalonia); the feed
// writes R2 Nord and R2 Sud as «R2N» and «R2S»
const LINES = ['R1', 'R2', 'R2N', 'R2S', 'R3', 'R4', 'R7', 'R8', 'R11', 'R13', 'R14', 'R15', 'R16', 'R17'];
const TRIPS = 'https://gtfsrt.renfe.com/trip_updates.json', VEHICLES = 'https://gtfsrt.renfe.com/vehicle_positions.json';
// the AVE's delays (04-11): Renfe's long-distance feed, the same licence and also without CORS
const LD = 'https://gtfsrt.renfe.com/trip_updates_LD.json';
// FGC's trips (03-12): its open data portal (CC BY 4.0) keeps the feed, rewritten every minute, as a file of the
// dataset. The file keeps its address when rewritten (checked 03-12); should it change, the dataset's one record names
// the new one. The portal answers 5000 asks a day: one per answer, which the CDN keeps
const FGC_DATASET = 'https://dadesobertes.fgc.cat/api/explore/v2.1/catalog/datasets/trip-updates-gtfs_realtime';
const FGC_TRIPS = `${FGC_DATASET}/files/735985017f62fd33b2fe46e31ce53829`;

// retard: minutes late (below zero, early); parada: the next stop's stop_id; andana: the platform, when Renfe gives it
export type Train = { estat: 'circula', retard: number, parada: string, andana?: string } | { estat: 'cancelat' };
// cancelats: the cancelled regionals Renfe gives no position for, by their number in the Rodalies feed (see read);
// ave: the AVE by number (readAve), or null when the long-distance feed could not be read
// fgc: FGC's trains by their trip_id (readFgc), or null when FGC's feed could not be read
export interface Answer { llegit: string, trens: Record<string, Train>, cancelats: string[], ave?: Record<string, Train> | null,
  fgc?: Record<string, FgcTrain> | null }
// FGC gives no delay, only when a train is expected at its next stops: parada, the next stop (the station, without its
// platform: «FN», not «FN1»), and hora, when it leaves it, in minutes from the midnight its day starts (24:30 is 1470).
// The page knows the timetable and works the delay out
export type FgcTrain = { estat: 'circula', parada: string, hora: number } | { estat: 'cancelat' };

interface Feed { header?: { timestamp?: string }, entity?: Entity[] }
interface Entity {
  vehicle?: { trip?: { tripId?: string }, vehicle?: { label?: string } },
  tripUpdate?: { trip?: { tripId?: string, scheduleRelationship?: string }, stopTimeUpdate?: { stopId?: string }[], delay?: number },
}

// the trips of a weekday in the Rodalies feed: «5181S…» is a Saturday's (L M X J V S D, Monday first)
const LETTER = 'DLMXJVS';
const MADRID_DAY = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Madrid', weekday: 'short' });
const MADRID_DATE = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' });
const todayDate = (): string => MADRID_DATE.format(new Date());
const todayLetter = (): string => LETTER[['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(MADRID_DAY.format(new Date()))];

// the update carries a tripId that is not always the train number (5181S30503R15 is the 17505); the position carries
// both, its label being «R15-17505». A cancelled train does not run, so it has no position (02-11: 11 cancelled,
// none with one): its tripId is the Rodalies feed's trip_id, whose middle number is that feed's own (not always the
// train number either), and the page, which has both in red.json, finds the train. Only today's: `day` is the letter
// of today's weekday in Madrid
export function read(trips: Feed, vehicles: Feed, day: string = todayLetter()): Answer {
  const number = new Map<string, { n: string, andana?: string }>();
  for(const e of vehicles.entity ?? []){
    const id = e.vehicle?.trip?.tripId, m = e.vehicle?.vehicle?.label?.match(/^(R\d+[NS]?)-(\d+)(?:-PLATF\.\((\w+)\))?/);
    if(id && m && LINES.includes(m[1])) number.set(id, { n: m[2], ...(m[3] ? { andana: m[3] } : {}) });
  }
  const trens: Record<string, Train> = {}, cancelats: string[] = [];
  for(const e of trips.entity ?? []){
    const u = e.tripUpdate, id = u?.trip?.tripId ?? '', v = number.get(id);
    const cancelled = u?.trip?.scheduleRelationship === 'CANCELED';
    if(u && !v && cancelled){
      const m = id.match(/^\d{4}([A-Z])(\d+)(R\d+[NS]?)$/);
      if(m && m[1] === day && LINES.includes(m[3])) cancelats.push(m[2]);
    }
    if(!u || !v) continue;
    if(cancelled){ trens[v.n] = { estat: 'cancelat' }; continue; }
    trens[v.n] = { estat: 'circula', retard: Math.round((u.delay ?? 0) / 60), parada: u.stopTimeUpdate?.[0]?.stopId ?? '',
      ...(v.andana ? { andana: v.andana } : {}) };
  }
  // the feeds say when Renfe wrote them: the answer is as old as the older one
  const at = Math.min(...[trips, vehicles].map(f => Number(f.header?.timestamp) * 1000));
  return { llegit: new Date(isNaN(at) ? 0 : at).toISOString(), trens, cancelats };
}

// the AVE (04-11, Àlex: option A, as the regionals): its delay comes in Renfe's long-distance feed, whose tripId is
// the train number (five digits, as in red.json: «03073»), one more digit and the day: «0307312026-11-05». Only
// `date`'s trains (today's in Madrid)
export function readAve(ld: Feed, date: string): Record<string, Train> {
  const trens: Record<string, Train> = {};
  for(const e of ld.entity ?? []){
    const u = e.tripUpdate, m = u?.trip?.tripId?.match(/^(\d{5})\d(\d{4}-\d\d-\d\d)$/);
    if(!u || !m || m[2] !== date) continue;
    const had = trens[m[1]];
    if(u.trip?.scheduleRelationship === 'CANCELED'){ if(!had) trens[m[1]] = { estat: 'cancelat' }; continue; }
    // the feed gives a train once per digit after its number, and now and then twice with two delays (04-11, 07:22:
    // the 03062 with +4 and +11 min): the smaller one is kept, so the page never sends anyone too late to catch it;
    // a copy that runs beats a cancelled one
    const t: Train = { estat: 'circula', retard: Math.round((u.delay ?? 0) / 60), parada: u.stopTimeUpdate?.[0]?.stopId ?? '' };
    if(had?.estat !== 'circula' || t.retard < had.retard) trens[m[1]] = t;
  }
  return trens;
}

// the few fields of a GTFS-RT feed FGC's needs, read from its protocol buffer: no library for 40 lines. A field is its
// number and kind in a varint; kind 0 a varint, 2 bytes with their length before them, 1 and 5 eight and four bytes
type Fields = Map<number, (number | Uint8Array)[]>;
function fields(b: Uint8Array): Fields {
  const out: Fields = new Map();
  let i = 0;
  const varint = (): number => { let n = 0, m = 1, c; do { c = b[i++]; n += (c & 127) * m; m *= 128; } while(c & 128 && i < b.length); return n; };
  while(i < b.length){
    const key = varint(), kind = key % 8;
    let v: number | Uint8Array;
    if(kind === 0) v = varint();
    else if(kind === 2){ const n = varint(); v = b.subarray(i, i + n); i += n; }
    else if(kind === 1 || kind === 5){ i += kind === 1 ? 8 : 4; continue; }
    else throw new Error('not a feed');
    const f = Math.floor(key / 8);
    out.set(f, [...out.get(f) ?? [], v]);
  }
  return out;
}
const bytes = (f: Fields, n: number): Uint8Array[] => (f.get(n) ?? []).filter((v): v is Uint8Array => v instanceof Uint8Array);
const one = (f: Fields, n: number): Fields => fields(bytes(f, n)[0] ?? new Uint8Array());
const text = (f: Fields, n: number): string => new TextDecoder().decode(bytes(f, n)[0] ?? new Uint8Array());
const num = (f: Fields, n: number): number => Number((f.get(n) ?? []).find(v => typeof v === 'number') ?? 0);

// the midnight a Madrid day starts, in seconds: Madrid is one or two hours ahead of UTC
const MADRID_HOUR = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Madrid', hour: 'numeric', hourCycle: 'h23' });
const midnight = (date: string): number => { const utc = Date.parse(date + 'T00:00:00Z'); return utc / 1000 - Number(MADRID_HOUR.format(utc)) * 3600; };

// FGC's trains of `date` (today in Madrid): a FeedMessage (1 header, with 3 its time; 2 entity) whose entities carry a
// TripUpdate (3), with its trip (1: 1 trip_id, 3 start_date, 4 schedule_relationship, 3 is CANCELED) and the stops to
// come (2: 4 stop_id, 3 departure and 2 arrival, both with 2 the time)
export function readFgc(feed: Uint8Array, date: string): { llegit: string, trens: Record<string, FgcTrain> } {
  const msg = fields(feed), day = date.replaceAll('-', ''), zero = midnight(date), trens: Record<string, FgcTrain> = {};
  for(const e of bytes(msg, 2)){
    const u = one(fields(e), 3), trip = one(u, 1), id = text(trip, 1);
    if(!id || text(trip, 3) !== day) continue;
    if(num(trip, 4) === 3){ trens[id] = { estat: 'cancelat' }; continue; }
    const next = bytes(u, 2)[0];
    if(!next) continue;
    const stop = fields(next), at = num(one(stop, 3), 2) || num(one(stop, 2), 2);
    if(at) trens[id] = { estat: 'circula', parada: text(stop, 4).replace(/\d+$/, ''), hora: Math.round((at - zero) / 6) / 10 };
  }
  return { llegit: new Date(num(one(msg, 1), 3) * 1000).toISOString(), trens };
}

// Renfe now and then cuts a connection or does not answer (30-10: 5 asks in 80): one more try, both within the 5 s
// a single one had
const WAIT = 2500, TRIES = 2;
async function feed(url: string): Promise<Feed | null> {
  for(let i = 0; i < TRIES; i++){
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(WAIT) });
      if(res.ok) return await res.json() as Feed;
    } catch { /* asked again below */ }
  }
  return null;
}

// FGC's feed, by the file's address or, if that fails, by the one the dataset names now; null when neither answers or
// what comes is not a feed
async function fgcFeed(): Promise<Uint8Array | null> {
  const get = async (url: string): Promise<Response | null> => {
    try { const res = await fetch(url, { signal: AbortSignal.timeout(WAIT) }); return res.ok ? res : null; } catch { return null; }
  };
  let res = await get(FGC_TRIPS);
  if(!res){
    const named = await get(`${FGC_DATASET}/records?limit=1`);
    const url = named && ((await named.json().catch(() => null)) as { results?: { file?: { url?: string } }[] } | null)?.results?.[0]?.file?.url;
    res = url ? await get(url) : null;
  }
  return res ? new Uint8Array(await res.arrayBuffer()) : null;
}
// FGC's trains, unless its feed is older than the 3 minutes the page trusts (FGC rewrites it every minute)
function fgcTrains(b: Uint8Array | null): Record<string, FgcTrain> | null {
  if(!b) return null;
  try {
    const f = readFgc(b, todayDate());
    return Date.now() - Date.parse(f.llegit) < 3*60e3 ? f.trens : null;
  } catch { return null; }
}

export default {
  async fetch(): Promise<Response> {
    const [trips, vehicles, ld, fgc] = await Promise.all([feed(TRIPS), feed(VEHICLES), feed(LD), fgcFeed()]);
    // a feed that cannot be read: a 502, which the CDN does not keep, so the next visitor asks again. The page then
    // knows nothing of any train, which is not the same as a train not running yet
    if(!trips || !vehicles) return new Response(JSON.stringify({ error: 'renfe' }), { status: 502, headers: {
      'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
    // the long-distance feed failing says nothing of the regionals: the AVE is then unknown, never «not running»
    // and FGC failing, nothing of Renfe's
    const answer: Answer = { ...read(trips, vehicles), ave: ld ? readAve(ld, todayDate()) : null, fgc: fgcTrains(fgc) };
    return new Response(JSON.stringify(answer), { headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=0',   // the browser always asks; the CDN answers from its copy
      // Renfe rewrites its feeds every 20 s: however many visitors come, it is asked at most that often per region.
      // If Renfe fails, the CDN gives the last answer for 2 more minutes instead of the 502 (the page trusts 3)
      'Vercel-CDN-Cache-Control': 's-maxage=20, stale-while-revalidate=20, stale-if-error=120' } });
  },
};
