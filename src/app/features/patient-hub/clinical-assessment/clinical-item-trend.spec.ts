import { clinicalItemTrend, numericValue } from './clinical-item-trend';

describe('clinical-item-trend', () => {
  it('extrai o número do valor, com vírgula decimal e média de faixa; sem número, null', () => {
    expect(numericValue('4')).toBe(4);
    expect(numericValue('4,2')).toBe(4.2);
    expect(numericValue('183–257')).toBe(220);
    expect(numericValue('')).toBeNull();
    expect(numericValue('abc')).toBeNull();
  });

  it('transforma as medições reais em pontos, na ordem recebida', () => {
    const series = clinicalItemTrend([
      { at: '2026-11-20T10:00:00-03:00', value: '4' },
      { at: '2026-11-25T10:00:00-03:00', value: '6,5' },
    ]);

    expect(series).toEqual([
      { label: '20/11', value: 4 },
      { label: '25/11', value: 6.5 },
    ]);
  });

  it('ignora medição sem número', () => {
    const series = clinicalItemTrend([
      { at: '2026-11-20T10:00:00-03:00', value: 'x' },
      { at: '2026-11-21T10:00:00-03:00', value: '1' },
      { at: '2026-11-22T10:00:00-03:00', value: '2' },
    ]);

    expect(series.map(p => p.value)).toEqual([1, 2]);
  });

  it('com menos de 2 medições não há série (nada é inventado)', () => {
    expect(clinicalItemTrend([])).toEqual([]);
    expect(clinicalItemTrend([{ at: '2026-11-20T10:00:00-03:00', value: '4' }])).toEqual([]);
  });
});
