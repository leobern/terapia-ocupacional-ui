import { type DynamicGroup, type DynamicRecord } from './dynamic-layout.models';
import { displayRecord, recordSeries } from './record-display';

const rec = (
  id: string,
  typeId: string,
  values: Record<string, string>,
  extra: Partial<DynamicRecord> = {},
): DynamicRecord => ({
  id,
  ranges: [],
  size: 25,
  title: id,
  typeId,
  unit: '',
  values,
  ...extra,
});

describe('displayRecord', () => {
  const weight = rec('w', 'weight', { '2026-05-28': '51,0' }, { unit: 'kg' });
  const height = rec('h', 'height', { '2026-05-28': '163' }, { unit: 'cm' });
  const bmi = rec('b', 'bmi', {}, { unit: 'kg/m²' });
  const groups: DynamicGroup[] = [{ id: 'g', records: [weight, height, bmi], title: 'G' }];

  it('mostra o valor e o status da faixa', () => {
    const glim = rec(
      'x',
      'nrs',
      { '2026-05-28': '4' },
      { ranges: [{ from: 3, label: 'Em risco', to: 7, tone: 'warning' }], unit: 'pontos' },
    );

    expect(displayRecord([], glim, '2026-05-28')).toEqual({
      status: { label: 'Em risco', tone: 'warning' },
      unit: 'pontos',
      value: '4',
    });
  });

  it('sem valor na data fica sem dado e sem status', () => {
    expect(displayRecord(groups, weight, '2026-05-01')).toEqual({ status: null, unit: 'kg', value: null });
  });

  it('calcula o IMC do peso e da altura da data', () => {
    expect(displayRecord(groups, bmi, '2026-05-28').value).toBe('19,2');
    expect(displayRecord(groups, bmi, '2026-05-01').value).toBeNull();
  });

  it('IMC fica sem dado quando falta peso ou altura na tela', () => {
    const onlyWeight: DynamicGroup[] = [{ id: 'g', records: [weight, bmi], title: 'G' }];

    expect(displayRecord(onlyWeight, bmi, '2026-05-28').value).toBeNull();
    expect(displayRecord([{ id: 'g', records: [bmi], title: 'G' }], bmi, '2026-05-28').value).toBeNull();
  });
});

describe('recordSeries', () => {
  const weight = rec('w', 'weight', { '2026-05-29': '52', '2026-05-28': '51,0', '2026-05-30': 'x' }, { unit: 'kg' });
  const height = rec('h', 'height', { '2026-05-28': '163', '2026-05-29': '163' }, { unit: 'cm' });
  const bmi = rec('b', 'bmi', {}, { unit: 'kg/m²' });
  const groups: DynamicGroup[] = [{ id: 'g', records: [weight, height, bmi], title: 'G' }];

  it('ordena por dia e ignora valor que não é número', () => {
    expect(recordSeries(groups, weight).map(p => [p.label, p.value])).toEqual([
      ['28/05', 51],
      ['29/05', 52],
    ]);
  });

  it('o IMC sai do peso e da altura de cada dia', () => {
    expect(recordSeries(groups, bmi).length).toBe(2);
  });

  it('IMC sem registro de peso fica sem série', () => {
    expect(recordSeries([{ id: 'g', records: [bmi], title: 'G' }], bmi)).toEqual([]);
  });
});
