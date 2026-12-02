import type { ViewState } from './state';
import { dayAt } from './shown';
import { servedFrom } from './towns';

// what the visitor chooses on the hero, each control as one choice: the platform clock and «avui» (now), a day of «dia»'s calendar, a trip
// of the board (on its own day), the ruler and its keys (on the day looked at), another town or station, the arrows.
// choose() says what the view becomes, so no control decides by itself what to forget. Pure: scripts/test/ runs it
export type Choice =
  | { kind: 'now' }
  | { kind: 'day', day: string }
  | { kind: 'trip', minute: number, ave: boolean, day: string }
  | { kind: 'ruler', minute: number, ave: boolean }
  | { kind: 'town', id: string }
  | { kind: 'station', id: string }
  | { kind: 'swap' };

// another day looked at («Dia», tomorrow or later): one of that day's trains chosen (the same rule as `picked` in shown.ts)
const onTomorrow = (v: ViewState, today: string) => !v.useNow && !!v.day && v.day > today;

export function choose(v: ViewState, c: Choice, now: { date: string, min: number }): ViewState {
  switch(c.kind){
    case 'now': return { ...v, useNow: true, minute: null, day: null, ave: false };
    case 'day': return { ...v, useNow: false, ...dayAt(now, v, c.day) };
    case 'trip': return { ...v, useNow: false, minute: c.minute, ave: c.ave, day: c.day };
    case 'ruler': return { ...v, useNow: false, minute: c.minute, ave: c.ave, day: onTomorrow(v, now.date) ? v.day : null };
    // a new town or station starts again from now, on the day looked at. A town with no train from the station chosen
    // takes the first station that has one (02-12: Igualada from Sants goes to Plaça Espanya); a station chosen stays
    case 'town': case 'station': {
      const at = c.kind === 'town' ? servedFrom(c.id) : [];
      const w = c.kind === 'town' ? { ...v, town: c.id, station: at.length && !at.includes(v.station) ? at[0] : v.station } : { ...v, station: c.id };
      return onTomorrow(v, now.date) ? { ...w, useNow: false, ...dayAt(now, w, v.day!) } : { ...w, useNow: true, ave: false };
    }
    case 'swap': return { ...v, dir: v.dir === 'casa' ? 'bcn' : 'casa' };
  }
}
