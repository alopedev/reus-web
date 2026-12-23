// How long a live source is waited for (notices, delays, the weather), counted only while the page is free. A plain
// timeout also counts the time a slow device spends on its first painting: it fell due before the page could read an
// answer already in (23-12). A tick late by seconds counts as one tick
const TICK = 250;

export function patience(ms: number, wait: (fn: () => void, ms: number) => void = (fn, d) => { setTimeout(fn, d); }): AbortSignal {
  const c = new AbortController(); let left = Math.ceil(ms/TICK);
  const tick = () => { if(--left <= 0) c.abort(); else wait(tick, TICK); };
  wait(tick, TICK);
  return c.signal;
}
