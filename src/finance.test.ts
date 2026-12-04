import { describe, expect, it } from 'vitest';
import { documentNumber, documentTotals, formatMillimes, lineTotals, margin, monthBounds, monthLabel, monthsOfYear, parseDt, shiftMonth } from './finance';

describe('mois', () => {
  it('décale les mois en changeant d’année', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2026-05', -17)).toBe('2024-12');
  });
  it('bornes du mois, années bissextiles comprises', () => {
    expect(monthBounds('2028-02')).toEqual({ first: '2028-02-01', last: '2028-02-29' });
    expect(monthBounds('2026-02').last).toBe('2026-02-28');
    expect(monthBounds('2026-12').last).toBe('2026-12-31');
  });
  it('libellés', () => {
    expect(monthLabel('2026-08')).toBe('août 2026');
    expect(monthsOfYear(2026)).toHaveLength(12);
    expect(monthsOfYear(2026)[11]).toBe('2026-12');
  });
});

describe('montants', () => {
  it('affiche les dinars et les millimes', () => {
    expect(formatMillimes(1_250_500)).toBe('1 250,500 DT');
    expect(formatMillimes(2_000_000)).toBe('2 000 DT');
    expect(formatMillimes(-45_000)).toBe('−45 DT');
    expect(formatMillimes(45_000, { sign: true })).toBe('+45 DT');
  });
  it('lit un montant saisi', () => {
    expect(parseDt('1 250,5')).toBe(1_250_500);
    expect(parseDt('85.125 DT')).toBe(85_125);
    expect(parseDt('12')).toBe(12_000);
    expect(parseDt('1,2345')).toBeNull();
    expect(parseDt('abc')).toBeNull();
    expect(parseDt('')).toBeNull();
  });
});

describe('factures', () => {
  it('ligne : remise puis TVA, arrondies au millime', () => {
    expect(lineTotals({ quantity: 3, unitPriceMillimes: 33_333, vatRate: 19, discountPct: 10 })).toEqual({
      grossMillimes: 99_999, discountMillimes: 10_000, netMillimes: 89_999, vatMillimes: 17_100, totalMillimes: 107_099,
    });
    expect(lineTotals({ quantity: 1.5, unitPriceMillimes: 1_001, vatRate: 0, discountPct: 0 }).netMillimes).toBe(1_502);
  });
  it('document : TVA par taux et timbre fiscal', () => {
    const t = documentTotals([
      { quantity: 10, unitPriceMillimes: 100_000, vatRate: 19, discountPct: 0 },
      { quantity: 2, unitPriceMillimes: 50_000, vatRate: 7, discountPct: 50 },
      { quantity: 1, unitPriceMillimes: 20_000, vatRate: 19, discountPct: 0 },
    ], 1_000);
    expect(t.netMillimes).toBe(1_070_000);
    expect(t.discountMillimes).toBe(50_000);
    expect(t.vatBreakdown).toEqual([
      { rate: 19, baseMillimes: 1_020_000, vatMillimes: 193_800 },
      { rate: 7, baseMillimes: 50_000, vatMillimes: 3_500 },
    ]);
    expect(t.vatMillimes).toBe(197_300);
    expect(t.totalMillimes).toBe(1_070_000 + 197_300 + 1_000);
  });
  it('sans ligne : aucun timbre', () => {
    expect(documentTotals([], 1_000).totalMillimes).toBe(0);
  });
  it('numéros', () => {
    expect(documentNumber('invoice', 2026, 7)).toBe('F-2026-0007');
    expect(documentNumber('quote', 2027, 12345)).toBe('D-2027-12345');
  });
  it('marge', () => {
    expect(margin(-50, 200)).toBe(-0.25);
    expect(margin(10, 0)).toBeNull();
  });
});
