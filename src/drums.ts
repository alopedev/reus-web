// the drums of a split-flap board, without the drawing (departures.ts): what each cell shows at a given moment, and the
// flap falling over it. A drum only turns forwards, through every digit, as the real ones; taken to a new time while it
// turns, the falling flap lands first. Pure, tested in scripts/test/departures.test.ts
export const DIGITS = ' 0123456789';
// what the drum of a place in «HH:MM» carries: no hour starts past 2 and no minutes past 5, so no flap ever shows an
// hour that does not exist. Four places a time, one time after another
export const drum = (i: number): string => i % 4 === 0 ? ' 012' : i % 4 === 2 ? ' 012345' : DIGITS;
export const STEP = 52;   // ms: one flap

// the flaps from one digit to another, the last being where it rests; at most `most`, the last ones
export function path(from: string, to: string, most = DIGITS.length, on = DIGITS): string {
  const n = on.length, a = Math.max(0, on.indexOf(from)), b = Math.max(0, on.indexOf(to));
  let out = '';
  for(let k = a; k !== b;){ k = (k + 1) % n; out += on[k]; }
  return out.slice(-most);
}

export interface Face { cur: string; next: string; p: number }   // the digit showing, the one behind, how far the flap has fallen
export interface Turn { most?: number; stagger?: number; rows?: number; spin?: boolean }   // rows: ms from one row to the next

export function createDrums(n: number){
  const cells = Array.from({ length: n }, () => ({ seq: ' ', t0: 0 }));   // seq: what it shows, then the flaps to come
  const at = (i: number, t: number): Face => {
    const { seq, t0 } = cells[i], k = (t - t0)/STEP;
    if(k <= 0 || seq.length === 1) return { cur: seq[0], next: seq[0], p: 0 };
    const f = Math.floor(k), last = seq.length - 1;
    return f >= last ? { cur: seq[last], next: seq[last], p: 0 } : { cur: seq[f], next: seq[f + 1], p: k - f };
  };
  return {
    at,
    set(to: string[]){ cells.forEach((c, i) => { c.seq = to[i] ?? ' '; c.t0 = 0; }); },
    // 3 flaps at most by default: a finger sliding along the ruler reads the time as it goes
    aim(to: string[], t: number, { most = 3, stagger = 0, rows = 0, spin = false }: Turn = {}){
      cells.forEach((c, i) => {
        const g = to[i] ?? ' ';
        if(c.seq.endsWith(g) && !spin) return;
        const { cur, next, p } = at(i, t);
        const from = p > 0 ? next : cur, turn = spin && p === 0 ? drum(i).slice(1) + ' ' : '';
        c.seq = cur + (p > 0 ? next : '') + turn + path(from, g, most, drum(i));
        c.t0 = p > 0 ? t - p*STEP : t + i*stagger + Math.floor(i/8)*rows;
      });
    },
    turning: (t: number) => cells.some(c => (t - c.t0)/STEP < c.seq.length - 1),
  };
}
