import './styles/detail.css';
import { byId } from './dom';
import { closeSheet, closesSoftly, givesFocusBack } from './sheet';
import { news, type LineNews } from './notice';
import type { TripBus } from './journey';
import { ticket, journeyPart, delayPart } from './ticket';
import type { Where } from './shown';
import type { Fare } from './preus';

// what the sheet tells about the train shown: its line and trip, times, when it leaves, how long, how many stops,
// the way to buy it, the message for home and what is known of its line's notices
export interface Trip {
  line: string; from: string; to: string; dep: string; arr: string;
  when: string; length: string; buy: string; remind: string; price: Fare; ave: string; home: string; news: LineNews;
  where: Where | null;               // while the train is on its way: where the timetable puts it
  calls: [name: string, time: string][] | null;   // the stops between its ends, null when not known
  fresh: { dep: string, arr: string } | null;   // the times it has now, when late
  live: string;                      // its live delay in a sentence (Renfe's feed); '' when on time or not known
  bus: TripBus | null;               // the part of its trip by bus (works on the line), drawn and said
}
export interface Detail { open(t: Trip): void; refresh(t: Trip): void }

// the trip's detail on a phone (6B, Àlex 06-10): a sheet of paper that comes up from the bottom when a train of the
// board is tapped. A native <dialog>, like the town chooser: Esc, the trapped focus and the inert backdrop come
// from the browser. It leaves the way it came (`sheet.ts`); closing it hands the focus back to the board's big train
export function setupDetail(): Detail {
  const dialog = byId<HTMLDialogElement>('detalle');
  let said = '', line = '', drawn = '', late = '', when = '';
  function open(t: Trip): void {
    said = news(t.news); line = t.line; drawn = journeyPart(t); late = delayPart(t); when = t.when;
    dialog.innerHTML = ticket(t);
    dialog.showModal();
    dialog.querySelector<HTMLElement>('.pliego')?.focus();   // the sheet itself: no ring on a control the finger did not choose
  }
  // the notices can arrive, or change, while the sheet is open: only their block is redrawn (same line), the focus
  // stays put. So does the wagon, a minute further on (gone once the train has arrived)
  function refresh(t: Trip): void {
    if(!dialog.open || t.line !== line) return;
    const put = (sel: string, was: string, now: string, after: string): string => {
      if(now === was) return was;
      dialog.querySelector(sel)?.remove(); if(now) dialog.querySelector(after)?.insertAdjacentHTML('afterend', now);
      return now;
    };
    const el = dialog.querySelector('.avisos'), html = news(t.news);
    if(el && html !== said) el.outerHTML = said = html;
    drawn = put('.viatge', drawn, journeyPart(t), '#detalleH'); late = put('.retard', late, delayPart(t), '.viatge');
    if(t.when !== when) dialog.querySelector('.quan')!.textContent = when = t.when;
  }
  // a tap outside, Esc or the back gesture slide it back down (Àlex 20-10, option A); the ✕ is only for the keyboard
  // and the reader (Àlex: «quita la x»): hidden until it gets the keyboard's focus
  closesSoftly(dialog);
  dialog.addEventListener('click', e => { if((e.target as HTMLElement).closest('.x')) closeSheet(dialog); });
  givesFocusBack(dialog, () => byId('board').querySelector<HTMLElement>('.big'));
  return { open, refresh };
}
