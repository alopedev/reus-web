import { actions } from './talons';
import { news } from './notice';
import { wagonSvg, busSheet } from './journey';
import { LINE, lineStyle } from './towns';
import { esc } from './html';
import type { Trip } from './detail';
import { money } from './preus';

// the train's sheet on a phone, as a ticket (23-12): on its paper the trip (when it leaves, both ends with their times,
// how long, every stop), and under the perforation what to do with it. detail.ts opens it, keeps it up to date and
// closes it. Pure: the HTML, from shown()

// the wagon in ink: the sheet is paper, a paper wagon would vanish on it
const INK = wagonSvg('#2D241C', '#EFE6D2');
// both ends and the line between them with how long it takes; while the train is on its way the wagon rides the line
// where the timetable puts it (Àlex 10-10, option A: only the two ends) and the words under it say where. Late, the
// times it now has in orange with the timetable's struck, as on the board
export function journeyPart(t: Trip): string {
  const end = (was: string, now?: string) => now ? `<span class="h nv"><s>${was}</s> ${now}</span>` : `<span class="h">${was}</span>`;
  return `<div class="viatge"><p class="horas">${end(t.dep, t.fresh?.dep)} <span class="tram"><span class="dur">${esc(t.length)}</span><span class="via" aria-hidden="true">`
    + `${t.where ? `<span class="vago" style="left:${(t.where.at*100).toFixed(2)}%">${INK}</span>` : ''}</span></span> ${end(t.arr, t.fresh?.arr)}</p>`
    + `<p class="ends"><span>${esc(t.from)}</span> <span>${esc(t.to)}</span></p>${t.where ? `<p class="ara">${esc(t.where.words)}</p>` : ''}</div>`;
}
// the live delay under the times (option A, Àlex 10-10): nothing when on time
export const delayPart = (t: Trip): string => t.live ? `<p class="retard">${esc(t.live)}</p>` : '';
// the stops, folded: the sheet stays as short as the thumb needs it, and the whole trip is one tap away
function stops(t: Trip): string {
  if(!t.calls) return '';
  const n = t.calls.length, many = n === 0 ? 'Sense parades' : n === 1 ? '1 parada' : `${n} parades`;
  if(!n) return `<p class="directe">${many}</p>`;
  return `<details class="parades" style="--c:${LINE[t.line] ?? '#2D241C'}"><summary>${many}</summary><ol>${t.calls.map(([name, h]) => `<li><b>${h}</b> ${esc(name)}</li>`).join('')}</ol></details>`;
}
// its price (Àlex 25-12, option A): under the trip, on its own line (a long countdown would push it off the head),
// the price at the right as a printed ticket has it and what it is at its left: Renfe's, for a single ticket. A fast
// train's moves with the day and the seats left, and the ticket says so instead of guessing
const price = (t: Trip): string => !t.price ? '' : 'euros' in t.price
  ? `<p class="senzill"><span>Bitllet senzill, preu de Renfe.</span> <b class="preu">${money(t.price.euros).replace(' ', '&nbsp;')}</b></p>`
  : '<p class="senzill">Preu variable: el veuràs a Renfe.</p>';
export function ticket(t: Trip): string {
  return `<div class="pliego" tabindex="-1"><button type="button" class="x" aria-label="Tancar">✕</button>
    <div class="cos"><h3 id="detalleH"><span class="pill" style="${lineStyle(t.line)}">${esc(t.line)}</span><span class="sr"> ${esc(t.from)} → ${esc(t.to)}</span> <span class="quan">${esc(t.when)}</span></h3>
    ${journeyPart(t)}
    ${price(t)}
    ${delayPart(t)}
    ${t.bus ? busSheet(t.bus) : ''}
    ${t.ave ? `<p class="ave">${esc(t.ave)}</p>` : ''}
    ${stops(t)}
    ${news(t.news)}</div>
    <div class="botones">${actions(t)}</div></div>`;
}
