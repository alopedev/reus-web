// the live delays (10-10): api/retards.ts reads Renfe's real-time feeds, since the page cannot (no CORS), and answers
// per train number. What the page knows of a train is one of four things, never two: running (late, on time or
// early), cancelled, not in Renfe's feed (a train enters it only once it runs), or unknown (the function could not be
// reached, or its answer is old). Unknown is never taken for «on time»
import { createLive, type LiveOptions } from './live';
import { patience } from './patience';
import { NET, FAST, CATALUNYA, isFgc } from './time';

export type Train = { estat: 'circula', retard: number, parada: string, andana?: string } | { estat: 'cancelat' };
// cancelats: the cancelled regionals Renfe gives no position for, by their number in the Rodalies feed; ave: the AVE
// by number, from Renfe's long-distance feed (04-11), null when that feed failed and absent in an older answer
// fgc: FGC's trains by their trip_id (03-12), with their next stop and when they leave it (minutes of their day); null
// when FGC's feed failed, absent in an older answer
export type FgcTrain = { estat: 'circula', parada: string, hora: number } | { estat: 'cancelat' };
export interface Answer { llegit: string, trens: Record<string, Train>, cancelats?: string[], ave?: Record<string, Train> | null,
  fgc?: Record<string, FgcTrain> | null }

const FRESH = 30e3, WAIT = 6000, OLD = 3*60e3;   // Renfe rewrites every 20 s and the CDN keeps 40 s at most: 3 min is a broken feed

export type Ask = () => Promise<unknown>;
const askFunction: Ask = async () => {
  try {
    const res = await fetch('/api/retards', { signal: patience(WAIT), cache: 'no-store' });
    return res.ok ? await res.json() : null;
  } catch { return null; }
};

// red.json writes most trains by their number («17505») and the R11 by their whole GTFS id («5191M15918R11»)
const number = (n: string): string => n.match(/^\d{4}[A-Z](\d+)[A-Z]/)?.[1] ?? n;

// a train's number in the Rodalies feed, by which a cancellation without a position comes: `f` when red.json keeps
// one (the two feeds number some trains differently: 04-11, Sants 19:03 to Reus is AV_LD's 15039 and Rodalies' 30519,
// whose 15039 is the 20:03), otherwise its own. A number some other train has in Rodalies is never taken for this one
type Numbered = { n: string, f?: string, p?: string, s?: [string, number, number][] };
export function rodalies(trenes: Numbered[]): (n: string) => string | null {
  const own = new Map<string, string>(), taken = new Set<string>();
  for(const t of trenes){ if(t.f) { own.set(t.n, t.f); taken.add(t.f); } else if(!/^\d+$/.test(t.n)) taken.add(number(t.n)); }
  return n => own.get(n) ?? (/^\d+$/.test(n) && taken.has(n) ? null : number(n));
}

// an answer worth showing: the function's shape, read less than 3 minutes ago
const usable = (body: unknown, now: number): body is Answer => {
  const a = body as Answer | null;
  return !!a?.trens && typeof a.llegit === 'string' && now - Date.parse(a.llegit) < OLD;
};

export type Known = Train | { estat: 'sense' } | { estat: 'error' };

// follow() asks at most every 30 s (live.ts); onChange runs when what is known changes
export function createRetards(onChange: () => void, o: Omit<Partial<LiveOptions<Answer, ''>>, 'ask'> & { ask?: Ask, trenes?: Numbered[] } = {}){
  const { ask = askFunction, trenes = NET.trenes, ...rest } = o;
  const inRodalies = rodalies(trenes), aves = new Set(trenes.filter(t => t.p === FAST).map(t => t.n));
  const live = createLive<Answer, ''>(onChange, { fresh: FRESH, usable, sign: a => ({ trens: a.trens, ave: a.ave, fgc: a.fgc }), ...rest, ask: () => ask() });
  // an FGC train: FGC gives when it leaves its next stop, the timetable when it should; their difference is its delay
  // (FGC's trains join `trenes` with the town's file, so they are looked for when asked)
  const fgc = (n: string, said: FgcTrain): Train => {
    if(said.estat === 'cancelat') return said;
    const parada = said.parada === 'PC' ? CATALUNYA : said.parada;
    const due = trenes.find(t => t.n === n && isFgc(t.p ?? ''))?.s?.find(x => x[0] === parada)?.[2];
    return { estat: 'circula', retard: due === undefined ? 0 : Math.round(said.hora - due) || 0, parada };
  };
  return {
    follow: () => live.follow(''),
    // undefined before the first answer; then what the last answer says of it, while it is fresh
    train(n: string): Known | undefined {
      if(!live.answered()) return undefined;
      const a = live.answer();
      if(!a) return { estat: 'error' };
      // an AVE comes in its own part of the answer; without it (the feed failed, or an answer from before), unknown
      if(aves.has(n)) return a.ave ? a.ave[n] ?? { estat: 'sense' } : { estat: 'error' };
      // FGC's trip_ids have a «|» (data/fgc.json); its part of the answer missing or null, unknown
      if(n.includes('|')) return a.fgc ? (a.fgc[n] ? fgc(n, a.fgc[n]) : { estat: 'sense' }) : { estat: 'error' };
      const r = inRodalies(n);
      return a.trens[number(n)] ?? (r && a.cancelats?.includes(r) ? { estat: 'cancelat' } : { estat: 'sense' });
    },
  };
}
export type Retards = ReturnType<typeof createRetards>;
