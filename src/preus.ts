// the price of a ticket (Àlex, 25-12: see it without going to Renfe): a single adult ticket, as Renfe's own sales site
// sells it, read every week by scripts/extract_preus.py into data/preus.json. Renfe sells the regionals and the Avant
// at one regulated price per trip and kind of train; the other fast trains (AVE, Euromed, Alvia, Intercity) at prices
// that move with the day and the seats left, so they get no number. Rodalies and FGC go by fare zones (not yet). A
// wrong price is worse than none: anything not known, read too long ago or for another year, is nothing. Pure
import type { Train } from './time';

export interface Prices {
  llegit: string;                                // the day Renfe was read
  dies: string[];                                // the days asked about
  // per year of the day asked about (Renfe sells January's trains at the new year's prices before it begins), per
  // trip (its two stations, in order): Renfe's product → euros
  preus: Record<string, Record<string, Record<string, number>>>;
  trens: Record<string, string>;                 // train number → product
  avant: string[];                               // the products that are Avant
}
export type Fare = { euros: number } | { variable: true } | null;

// a price as a Catalan ticket writes it: «10,20 €»
export const money = (euros: number): string => euros.toFixed(2).replace('.', ',') + ' €';

// a price read more than three weeks ago may be old: Renfe changes them at the start of a year, or any day
const FRESH_DAYS = 21;
const REGIONAL = /^R1[1-7]$/;
// the number Renfe sells a train under: red.json gives the Rodalies feed's trains their whole GTFS id
const number = (id: string): string => id.match(/^\d{4}[A-Z](\d+)[A-Z]/)?.[1] ?? id;
const days = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 864e5;

export function fare(p: Prices | null, train: Train, from: string, to: string, on: { date: string, today: string }): Fare {
  const [, , id, line] = train;
  const kind = p?.trens[number(id)];
  if(line === 'AV' && !(kind && p?.avant.includes(kind))) return { variable: true };
  if(line !== 'AV' && !REGIONAL.test(line)) return null;
  if(!p || days(p.llegit, on.today) > FRESH_DAYS) return null;
  const trip = p.preus[on.date.slice(0, 4)]?.[[from, to].sort().join('-')];
  if(!trip) return null;
  if(kind) return trip[kind] !== undefined ? { euros: trip[kind] } : null;
  if(line === 'AV') return null;
  const regional = Object.keys(trip).filter(k => !p.avant.includes(k));
  return regional.length === 1 ? { euros: trip[regional[0]] } : null;
}
