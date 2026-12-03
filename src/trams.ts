// the ruler with many trains (Àlex 03-12, option A of three, «tramo continuo»): where trains come one after another,
// a line per train is only a grey smudge (Mataró 95 a day, L'Hospitalet 172: 2 px apart on a phone), so a stretch with
// a train at least every GAP minutes for SPAN minutes or more, and MIN trains or more, is drawn as one band from its
// first train to its last; the trains outside keep a line each. A town with few trains (Reus) has no band
import type { Mark } from './shown';

// a band keeps `on`, the train shown, if it is one of its trains: its line is drawn on the band, under the knob
export type Piece = { tick: Mark } | { band: { from: number, to: number, n: number, on?: number } };

const GAP = 20, SPAN = 120, MIN = 6;

export function trams(marks: Mark[]): Piece[] {
  const sorted = [...marks].sort((a, b) => a.dep - b.dep), out: Piece[] = [];
  for(let i = 0; i < sorted.length;) {
    let j = i;
    while(j + 1 < sorted.length && sorted[j + 1].dep - sorted[j].dep <= GAP) j++;
    const run = sorted.slice(i, j + 1);
    if(run.length >= MIN && run[run.length - 1].dep - run[0].dep >= SPAN) {
      const on = run.find(t => t.on);
      out.push({ band: { from: run[0].dep, to: run[run.length - 1].dep, n: run.length, ...(on ? { on: on.dep } : {}) } });
    }
    else out.push(...run.map(tick => ({ tick })));
    i = j + 1;
  }
  return out;
}
