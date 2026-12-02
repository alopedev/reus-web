// FGC (Ferrocarrils de la Generalitat) in the web (Àlex, 01-12: «FGC primero»; 02-12, A of three: the official line
// colours, like every other line). data/fgc.json has the shape of data/rodalies.json; the build joins the two
// (withFgc in src/split.ts) before cutting them into the index and one file per town, so an FGC town is fetched like a
// Rodalies one. Against the frozen timetables (scripts/baseline/fgc.json: FGC's first December week on the frozen
// days). `npm test`, no browser
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { split, withFgc } from '../../src/split.ts';
import { CATALUNYA, BCN, NET, addPart, direct, type Network } from '../../src/time.ts';
import { TOWNS, GROUPS, LINE, lineStyle } from '../../src/towns.ts';
import { find } from '../../src/find.ts';
import { shown, type Shown } from '../../src/shown.ts';
import type { ViewState } from '../../src/state.ts';
import { parse } from '../../api/calendari.ts';

const rod = JSON.parse(readFileSync('scripts/baseline/rodalies.json', 'utf8')) as Network;
const fgc = JSON.parse(readFileSync('scripts/baseline/fgc.json', 'utf8')) as Network;
const IGUALADA = 'IG', SANT_CUGAT = 'SC', ESPANYA = 'PE';

test('FGC joins Rodalies: its towns get a file of their own, its trains run on their days', () => {
  const all = withFgc(rod, fgc), { towns } = split(all);
  assert.equal(all.trenes.length, rod.trenes.length + fgc.trenes.length);
  assert.equal(all.estaciones[IGUALADA].comarca, 'Anoia');
  assert.ok(towns[IGUALADA].t.length > 10, 'Igualada has its trains');
  assert.ok(towns[IGUALADA].t.every(t => ['R6', 'R60', 'R63'].includes(t.p)));
  for(const day of Object.keys(fgc.dias)) assert.ok(towns[IGUALADA].dias[day]?.length, day);
  assert.equal(towns[ESPANYA], undefined, 'Plaça Espanya is in Barcelona: no file');
});

test('Plaça de Catalunya is one station: the FGC trains call at Rodalies’ own', () => {
  const all = withFgc(rod, fgc);
  assert.equal(all.estaciones.PC, undefined);
  assert.equal(all.estaciones[CATALUNYA].nombre, rod.estaciones[CATALUNYA].nombre);
  const s1 = all.trenes.filter(t => t.p === 'S1' && t.s.some(x => x[0] === SANT_CUGAT));
  assert.ok(s1.length && s1.every(t => t.s.some(x => x[0] === CATALUNYA)), 'every S1 to Sant Cugat calls at Plaça de Catalunya');
  assert.ok(all.estaciones[CATALUNYA].lineas?.includes('S1'), 'and the station lists the S1');
});

test('the Rodalies timetable is left as it was', () => {
  const before = JSON.stringify(rod);
  withFgc(rod, fgc);
  assert.equal(JSON.stringify(rod), before);
});

test('Plaça Espanya is the fifth Barcelona station, «Espanya» on the ticket', () => {
  assert.deepEqual(BCN.map(s => s.short), ['Sants', 'Gràcia', 'França', 'Catalunya', 'Espanya']);
  assert.deepEqual(BCN[4], { id: ESPANYA, name: 'Plaça Espanya', short: 'Espanya' });
});

test('the chooser offers the FGC towns, and their trains come with the town’s file', () => {
  const igualada = TOWNS.find(t => t.id === IGUALADA)!;
  assert.ok(igualada, 'Igualada is a town');
  assert.deepEqual(igualada.lines, ['R6', 'R60', 'R63']);
  assert.deepEqual(find('igual', TOWNS).map(t => t.name), ['Igualada']);
  const { towns } = split(withFgc(rod, fgc)), day = '2026-09-29';
  assert.deepEqual(direct(day, ESPANYA, IGUALADA), []);
  addPart(towns[IGUALADA]);
  const r6 = direct(day, ESPANYA, IGUALADA);
  assert.ok(r6.length >= 10, `${r6.length} trains from Plaça Espanya to Igualada`);
  addPart(towns[SANT_CUGAT]);
  const s = direct(day, CATALUNYA, SANT_CUGAT);
  assert.ok(s.length > 50 && s.every(t => t[3] === 'S1' || t[3] === 'S2'), `${s.length} S1 and S2 to Sant Cugat`);
  assert.ok(NET.estaciones[ESPANYA].barcelona);
});

test('every FGC town with a direct train is in the chooser, under three new groups', () => {
  const offered = new Set(TOWNS.map(t => t.id));
  const missing = Object.entries(fgc.estaciones).filter(([id, e]) => !e.barcelona && !offered.has(id)).map(([, e]) => e.nombre);
  assert.deepEqual(missing, []);
  assert.deepEqual(GROUPS.slice(-3).map(g => [g.label, g.lines]), [
    ['Sant Cugat · Terrassa · Sabadell', ['S1', 'S2']],
    ['Martorell · Montserrat · Manresa', ['R5', 'S4']],
    ['Sant Boi · Martorell · Igualada', ['R6', 'S8']]]);
});

test('every FGC line has FGC’s own colour, ink letters where white would not read (02-12, A of three)', () => {
  for(const line of new Set(fgc.trenes.map(t => t.p))) assert.ok(line in LINE, line);
  assert.match(lineStyle('S1'), /--c:#EF7900/);
  assert.match(lineStyle('S2'), /--c:#88BB0B/);
  assert.match(lineStyle('R6'), /--c:#B3B3B3;--t:#2D241C/);
});

const quiet = { line: () => undefined, read: () => null };
const train = (s: Shown) => { assert.equal(s.kind, 'train'); return s as Extract<Shown, { kind: 'train' }>; };
const TO_IGUALADA: ViewState = { dir: 'casa', useNow: true, minute: null, day: null, ave: false, town: IGUALADA, station: ESPANYA };

test('an FGC train has no «Compra» (the link is Renfe’s), no notices yet, and goes in the calendar', () => {
  addPart(split(withFgc(rod, fgc)).towns[IGUALADA]);
  const s = train(shown({ date: '2026-10-01', min: 600 }, TO_IGUALADA, quiet));
  assert.match(s.rows[0].line, /^R6/);
  assert.equal(s.buy, '');
  assert.equal(s.trip.buy, '');
  assert.deepEqual(s.lines, [], 'no FGC line goes to the stamp');
  assert.deepEqual(s.trip.news, { kind: 'none', line: s.rows[0].line });
  assert.ok(s.remind, 'it can be remembered');
  assert.ok(parse(new URL(s.remind, 'https://capacasa.alope.dev').searchParams), s.remind);
  assert.match(s.trip.home, /^Agafo l’R6 de les \d\d:\d\d a Plaça Espanya\. Arribo a Igualada/);
});
