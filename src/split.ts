import type { NetTrain, Network } from './time';

// data/rodalies.json (every other Rodalies line, contract in docs/referencias/datos-red-contrato.md) is 80 kB with
// gzip: too much for every visit. The build (vite.config.js) cuts it in two. The index goes with the page: every
// station, and one train per stopping pattern, with no days, enough for the town chooser to know each line's towns
// and their order. Each town gets a file of its own with every train that stops there and the days it runs (indices
// into its own `t`), fetched only when that town is chosen (addPart in time.ts). Barcelona's own stations get none:
// a trip always has a town at the other end. Pure: the tests split the frozen timetable the same way
export interface RodaliesIndex { estaciones: Network['estaciones']; patrons: NetTrain[] }
export interface Part { t: NetTrain[]; dias: Record<string, number[]> }

const shape = (t: NetTrain): string => t.p + ':' + t.s.map(x => x[0]).join(',');

export function split(rod: Network): { index: RodaliesIndex, towns: Record<string, Part> } {
  const seen = new Set<string>(), patrons: NetTrain[] = [];
  // a pattern's times only matter as differences (the chooser's tie-break, the fastest trip from Sants in towns.ts):
  // counted from its first stop, they are small numbers that pack better (FGC's 60 towns kept the scripts under 80 kB)
  for(const t of rod.trenes){
    const k = shape(t); if(seen.has(k)) continue;
    seen.add(k); const t0 = t.s[0][1];
    patrons.push({ ...t, s: t.s.map(x => [x[0], x[1] - t0, x[2] - t0] as typeof x) });
  }
  const runs = rod.trenes.map(() => [] as string[]);
  for(const [day, ids] of Object.entries(rod.dias)) for(const i of ids) runs[i]?.push(day);
  const towns: Record<string, Part> = {};
  for(const id of Object.keys(rod.estaciones)){
    if(rod.estaciones[id].barcelona) continue;
    const part: Part = { t: [], dias: {} };
    rod.trenes.forEach((t, i) => {
      if(!t.s.some(x => x[0] === id)) return;
      const j = part.t.push(t) - 1;
      for(const day of runs[i]) (part.dias[day] ??= []).push(j);
    });
    if(part.t.length) towns[id] = part;
  }
  return { index: { estaciones: rod.estaciones, patrons }, towns };
}

// FGC's trains (data/fgc.json, the same shape; Àlex 01-12) join Rodalies' before the cut, so an FGC town is one more
// town with its file. Their Plaça de Catalunya (PC) is Rodalies' own station: one station on the ticket for both. The
// FGC stops are letters (IG, SC, PE…) and never meet a Renfe stop_id. Pure: neither timetable is changed
const FGC_CATALUNYA = 'PC', CATALUNYA = '78805';
export function withFgc(rod: Network, fgc: Network): Network {
  const id = (s: string) => s === FGC_CATALUNYA ? CATALUNYA : s;
  const estaciones = { ...rod.estaciones };
  for(const [s, e] of Object.entries(fgc.estaciones)){
    if(s === FGC_CATALUNYA){
      const own = estaciones[CATALUNYA];
      if(own) estaciones[CATALUNYA] = { ...own, lineas: [...new Set([...own.lineas ?? [], ...e.lineas ?? []])] };
      else estaciones[CATALUNYA] = e;
    } else estaciones[s] = e;
  }
  const at = rod.trenes.length;
  const trenes = [...rod.trenes, ...fgc.trenes.map(t => ({ ...t, s: t.s.map(x => [id(x[0]), x[1], x[2]] as typeof x) }))];
  const dias: Record<string, number[]> = {};
  for(const [day, ids] of Object.entries(rod.dias)) dias[day] = [...ids];
  for(const [day, ids] of Object.entries(fgc.dias)) (dias[day] ??= []).push(...ids.map(i => i + at));
  return { ...rod, estaciones, trenes, dias };
}
