import { hhmm, type Bus } from './time';
import { lineStyle } from './towns';
import { journey } from './journey';
import { busWords, type Row, type Shown } from './shown';
import { atPlace, ofPlace } from './ca';

// the board's trips as they read: one row's HTML per trip, the train shown first. Every word of a row is decided here
// («el pròxim» or «ja ha sortit», «després» or «demà», a delay, «cancel·lat», «sense dades», the other station, what a
// screen reader hears); timetable.ts only puts it on the page. Pure: the direction and the phone come in as values, so
// scripts/test/ reads the rows in Node against the frozen timetable
// The window first on a phone (Àlex 19-10, P2 on one line): the highlighted time alone, and since 23-12 the next one
// small under its arrival
export function board(v: Extract<Shown, { kind: 'train' }>, ida: boolean, phone: boolean): string[] {
  // after a cancelled train, the one below is the one to take
  const lost = v.rows[0].live?.kind === 'cancel';
  // the station of a fast train that is not the town's stands on a phone where the next train would
  if(phone && v.rows[0].ave) return [trip(v.rows[0], ida, true, '', v.bus, false)];
  return v.rows.map(r => phone && !r.big ? second(r, lost) : trip(r, ida, phone, r.big ? journey(v.stops, r.dep, r.arr, v.where?.at ?? null, v.bus) : '', r.big ? v.bus : null, lost));
}

// the next train on a phone (23-12): «i si perdo aquest?» was only answered by sliding the ruler. Small, at the end of the
// board's second line; pressed, the flaps turn to it
function second(r: Row, lost: boolean): string {
  const w = r.morrow || (lost ? 'el pròxim' : 'després');
  return `<button type="button" class="tt seg" data-m="${r.dep}" data-d="${r.day}"${r.ave ? ' data-ave' : ''} aria-label="Mostra el ${r.morrow ? 'de demà' : lost ? 'pròxim' : 'de després'}: ${r.line} de les ${hhmm(r.dep)}${r.ave ? ' ' + r.other : ''}, arriba a les ${hhmm(r.arr)}"><span class="w">${w}</span> <span class="h">${hhmm(r.dep)}</span></button>`;
}

// a time in the board's cells: the departures are a split-flap board like the name's (23-12), a flap per digit and the
// colon between them; departures.ts turns them, and the wall's paint puts the cells behind
const cells = (min: number) => [...hhmm(min)].map(c => c === ':' ? '<u>:</u>' : `<i>${c}</i>`).join('');

// one trip of the board: line, departure, which one it is («el pròxim», with its countdown, and «després»; «demà»
// after today's last fast train from the other station, and on the train shown when tomorrow is looked at), arrival. A fast
// train from or to the town's other station says so at the end of its route, as the AVE did (Àlex, 08-11): Camp de Tarragona,
// Figueres-Vilafant, not the town. The train shown is big, with its route under it (journey.ts); the other is a button that shows it
// On a phone only the times are left, and a line under them; the trip is a button that opens its detail
// a trip that runs part of its way by bus (works on the line, option A, Àlex 05-11): on a phone, «bus + tren» (or
// «tren + bus») on that line
function trip(r: Row, ida: boolean, phone: boolean, rec: string, bus: Bus | null, lost: boolean): string {
  const {big, ave: isAve, until, morrow, live} = r;
  // the live delay (option A, Àlex 10-10; on the flaps since 23-12): the cells show when the train really leaves and
  // arrives, in orange, as a station corrects its board, and the timetable's time goes beside them struck by hand;
  // cancelled, struck; on time, nothing. Unknown says there is no live data yet, never «on time»
  const late = live?.kind === 'late' ? live : null, off = live?.kind === 'cancel';
  const was = late ? `<s>${hhmm(r.dep)}</s>` : '';
  const state = late ? ' nv' : off ? ' tach' : '';
  // one image to a screen reader, or it would spell each cell
  const time = (min: number, cls: string, id = '') => `<span class="t ${cls}"${id} role="img" aria-label="${hhmm(min)}">${cells(min)}</span>`;
  const dep = time(late ? late.dep : r.dep, 'cells' + state, big ? ' id="dep"' : '');
  const arr = `<span class="fl">→</span> ${time(late ? late.arr : r.arr, 'arr cells' + (late ? ' nv' : off ? ' off' : ''))}`;
  const pill = `<span class="pill${r.line === 'AV' ? ' av' : ''}" style="${lineStyle(r.line)}">${r.line}</span>`;
  if(phone){
    // two lines (C of «simplify the phone», Àlex 24-11): the times, and under them the countdown, where the train arrives when it is not the
    // town (a fast train to Camp de Tarragona or Figueres-Vilafant), the bus and «sense dades». No «›»: «Agafa’l» is the
    // sign. A delay says the timetable's time, struck; a cancellation says so in place of the countdown
    // one line, always (25-11): each part is a piece with its priority, and nota.ts leaves out what does not fit,
    // highest first; where a fast train arrives (0) never leaves, nor a cancellation
    const words: [string, number][] = off ? [['<span class="mes no">cancel·lat</span>', 0]] : ([
      [was, 1],
      [big ? (until ? 'en ' + until : r.gone ? 'ja ha sortit' : morrow) : morrow, 2],
      [isAve && !ida ? 'surt ' + ofPlace(r.other) : '', 0],
      [bus ? `<span class="gris">${bus.first ? 'bus + tren' : 'tren + bus'}</span>` : '', 1],
      [live?.kind === 'unknown' ? '<span class="gris">sense dades</span>' : '', 3],
    ] as [string, number][]).filter(([w]) => w);
    const note = words.map(([w, p]) => `<span data-p="${p}">${w}</span>`).join('<span class="sep"> · </span>');
    const where = isAve ? (ida ? ' a ' : ' des de ') + r.other : '';
    const said = late ? `, amb ${late.min} min de retard, surt cap a les ${hhmm(late.dep)} i arriba a les ${hhmm(late.arr)}` : off ? ', cancel·lat' : '';
    const label = `${r.line} de les ${hhmm(r.dep)}${where}${said || (big && until ? ', surt en ' + until : morrow ? ', ' + morrow : '') + `, arriba a les ${hhmm(r.arr)}`}${bus ? ', ' + busWords(bus) : ''}. Veure el detall i comprar`;
    return `<button type="button" class="trip${big ? ' big' : ' tt'}" data-m="${r.dep}" data-d="${r.day}"${isAve ? ' data-ave' : ''} aria-haspopup="dialog" aria-label="${label}">${pill} ${dep} ${arr} <span class="nota">${note}</span>${isAve && ida ? ` <span class="lloc">${r.other}</span>` : ''}</button>`;
  }
  // which train it is, in small, over the countdown in large: what a traveller asks the board first (23-12)
  const which = late ? `${was} <span class="mes">+${late.min} min</span>` : off ? '<span class="mes no">cancel·lat</span>' : r.gone ? 'ja ha sortit' : morrow || (r.next ? 'el pròxim' : 'surt');
  // the small row has no room for «després» and «des de Camp de Tarragona» both: its place under the other says the first
  const small = (s: string) => !isAve || ida ? s : s === 'després' ? `des de ${r.other}` : `${s}, ${ofPlace(r.other)}`;
  const w = big ? `<span class="nx${until ? '' : ' sol'}">${which}</span>${until ? `<span class="cm">,</span> <span class="soon${until.includes(' h') ? ' llarg' : ''}">en ${until}</span>` : ''}${live?.kind === 'unknown' ? ' <span class="gris"><span class="cm">·</span> sense dades</span>' : ''}`
    : small(morrow || (lost ? '<b>el pròxim</b>' : 'després'));
  const other = isAve ? `<span class="st${ida ? '' : ' de'}">${ida ? 'fins a' : 'des de'} ${r.other}</span>` : '';
  // spaces between the pieces: the grid ignores them, but the text (and a screen reader) keeps its words apart
  // the time is only a time: the way to Renfe is the stub «Compra» (talons.ts, A3, Àlex 18-10)
  const row = `${pill} ${dep} <span class="w">${w}</span> ${arr}`;
  if(big) return `<div class="trip big">${row} <span class="via">${other}${rec}</span></div>`;
  const label = `${r.line} de les ${hhmm(r.dep)}${isAve ? (ida ? ' a ' : ' des de ') + r.other : ''}, arriba a les ${hhmm(r.arr)}`;
  return `<button type="button" class="trip tt" data-m="${r.dep}" data-d="${r.day}"${isAve ? ' data-ave' : ''} aria-label="${label}">${row} ${isAve && ida ? `<span class="st">${atPlace(r.other)}</span>` : ''}</button>`;
}
