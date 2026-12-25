// the price of a ticket (src/preus.ts; Àlex, 25-12): what a train costs, read from Renfe's own sales site by
// scripts/extract_preus.py. One price only where Renfe sells the train at one regulated price (regionals and Avant);
// «variable» for the fast trains sold at prices that move with the day; nothing where it is not known, because a wrong
// price is worse than none. `npm test`, no browser
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fare, type Prices } from '../../src/preus.ts';
import type { Train } from '../../src/time.ts';

const SANTS = '71801', REUS = '71400', GIRONA = '79300', LLEIDA = '78400';
// as Renfe answered on 25-12-2026 for the 29-12 and the 02-01
const P: Prices = {
  llegit: '2026-12-25', dies: ['2026-12-29', '2027-01-02'], avant: ['008'],
  preus: {
    '2026': { '71400-71801': { E: 10.2 }, '71801-79300': { '008': 17.4, R: 8.95, X: 12 }, '71801-78400': { '008': 31.5, E: 16.35 } },
    '2027': { '71400-71801': { E: 10.2 }, '71801-79300': { '008': 17.4, R: 9.35, X: 12.5 } },
  },
  trens: { '15031': 'E', '15900': 'R', '15720': 'X', '34609': '008', '34062': '008' },
};
const t = (id: string, line: string): Train => [600, 690, id, line];
const on = { date: '2026-12-29', today: '2026-12-26' };

test('a regional train costs what Renfe sells it at, either way', () => {
  assert.deepEqual(fare(P, t('15031', 'R15'), SANTS, REUS, on), { euros: 10.2 });
  assert.deepEqual(fare(P, t('15031', 'R15'), REUS, SANTS, on), { euros: 10.2 });
});

test('on a trip with two kinds of regional, the price is the train’s own', () => {
  assert.deepEqual(fare(P, t('15900', 'R11'), SANTS, GIRONA, on), { euros: 8.95 });
  assert.deepEqual(fare(P, t('5163X15720R11', 'R11'), GIRONA, SANTS, on), { euros: 12 });
});

test('a regional Renfe did not list costs the trip’s only regional price, and none if there are two', () => {
  assert.deepEqual(fare(P, t('17501', 'R15'), SANTS, REUS, on), { euros: 10.2 });
  assert.deepEqual(fare(P, t('15111', 'R14'), SANTS, LLEIDA, on), { euros: 16.35 });
  assert.equal(fare(P, t('15999', 'R11'), SANTS, GIRONA, on), null);
});

test('an Avant has its one price; any other fast train a price that moves', () => {
  assert.deepEqual(fare(P, t('34609', 'AV'), SANTS, GIRONA, on), { euros: 17.4 });
  assert.deepEqual(fare(P, t('09737', 'AV'), SANTS, GIRONA, on), { variable: true });
});

test('no price for a trip Renfe was not asked about, nor for Rodalies or FGC', () => {
  assert.equal(fare(P, t('15031', 'R15'), SANTS, '71500', on), null);
  assert.equal(fare(P, t('25404', 'R2'), SANTS, '79100', on), null);
  assert.equal(fare(P, t('abc', 'S1'), '78805', 'TR', on), null);
});

// Renfe sells January's trains at the new year's prices before it begins (25-12-2026)
test('a train costs its own year’s price', () => {
  assert.deepEqual(fare(P, t('15900', 'R11'), SANTS, GIRONA, { date: '2027-01-02', today: '2026-12-26' }), { euros: 9.35 });
  assert.equal(fare(P, t('15111', 'R14'), SANTS, LLEIDA, { date: '2027-01-02', today: '2026-12-26' }), null);
});

test('prices read too long ago, or for another year, are not shown', () => {
  assert.equal(fare(P, t('15031', 'R15'), SANTS, REUS, { date: '2026-12-29', today: '2027-01-20' }), null);
  assert.equal(fare(P, t('15031', 'R15'), SANTS, REUS, { date: '2028-01-04', today: '2026-12-26' }), null);
  assert.equal(fare(null, t('15031', 'R15'), SANTS, REUS, on), null);
});
