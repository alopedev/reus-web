// How often the landscape is painted on a device that cannot keep up (23-12: painted in layers it costs more, and
// where there is no graphics card a frame takes most of a second). The browser lets a slow frame hold back everything
// else the page draws, so a tap, a sheet or the turn to the table waited behind the trees. Here the landscape waits
// instead: a new frame only once the last one is out of the graphics card and, the later it came, after a rest, up to
// as long as it took. A device that paints in time is never held back
export interface Pace {
  // asked on every animation frame. done: the graphics card has finished the frame being timed
  due(t: number, done: boolean): boolean;
  painted(t: number): void;      // a frame has just been sent
  timing(): boolean;             // one is on its way, being timed
  slow(): boolean;               // the last frames all came late: while the wall turns, the landscape stands still
}
const LATE = 60, VERY = 200;     // ms: a frame that takes longer is late (the landscape goes at 30 a second), or very late

export function createPace(): Pace {
  let at = 0, last = 0, cost = 0, late = 0, timing = false;
  return {
    due(t, done){
      // 5 s: a browser that never says so does not stop the train
      if(timing && (done || t - at > 5000)){ timing = false; cost = t - at; late = cost > LATE ? late + 1 : 0; }
      if(timing && (cost > LATE || t - at > LATE)) return false;
      return cost <= LATE || t - last >= cost*(1 + Math.min(1, (cost - LATE)/(VERY - LATE)));
    },
    painted(t){ last = t; if(!timing){ timing = true; at = t; } },
    timing: () => timing,
    slow: () => late >= 3,
  };
}
