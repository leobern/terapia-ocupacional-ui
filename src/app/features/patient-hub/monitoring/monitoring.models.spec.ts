import {
  comparisonDays,
  Device,
  DeviceAssessment,
  examRows,
  fromDailyEntries,
  SignalRecord,
  signalRows,
  SIGNALS,
  signalsForRoute,
  siteSummaries,
  summarizeDay,
} from './monitoring.models';

const day = new Date(2026, 4, 28);
const days = comparisonDays(day);
const iso = (d: number, hour = 8): string => new Date(2026, 4, d, hour).toISOString();
const signal = (id: string): (typeof SIGNALS)[number] => SIGNALS.find(s => s.id === id) as (typeof SIGNALS)[number];
const record = (signalId: string, d: number, extra: Partial<SignalRecord> = {}, hour = 8): SignalRecord => ({
  at: iso(d, hour),
  author: 'A',
  id: `${signalId}-${d}-${hour}`,
  signalId,
  ...extra,
});

describe('monitoring.models', () => {
  it('compara anteontem, ontem e o dia escolhido', () => {
    expect(days.map(d => d.getDate())).toEqual([26, 27, 28]);
  });

  it('filtra os sinais pela via; sem via ou mista mostra os dois grupos', () => {
    const ids = (route: string): string[] => signalsForRoute(route).map(s => s.id);

    expect(ids('NE')).toContain('residue');
    expect(ids('NE')).not.toContain('sepsis');
    expect(ids('NP')).toContain('sepsis');
    expect(ids('NP')).not.toContain('residue');
    expect(ids('NE + NP')).toEqual(jasmine.arrayContaining(['residue', 'sepsis']));
    expect(ids('').length).toBe(SIGNALS.length);
  });

  it('distingue "não registrado" de zero e resume cada tipo de sinal', () => {
    expect(summarizeDay(signal('vomit'), [], day)).toBe('—');
    expect(summarizeDay(signal('vomit'), [record('vomit', 28, { value: 0 })], day)).toBe('0');
    expect(
      summarizeDay(
        signal('diuresis'),
        [record('diuresis', 28, { value: 500 }), record('diuresis', 28, { value: 700 }, 12)],
        day,
      ),
    ).toBe('1.200');
    const glycemia = [record('glycemia', 28, { value: 210 }), record('glycemia', 28, { value: 132 }, 12)];

    expect(summarizeDay(signal('glycemia'), glycemia, day)).toBe('132–210');
    expect(summarizeDay(signal('glycemia'), glycemia.slice(0, 1), day)).toBe('210');
    expect(summarizeDay(signal('sepsis'), [record('sepsis', 28)], day)).toBe('Sim');
    expect(summarizeDay(signal('sepsis'), [record('sepsis', 28), record('sepsis', 28, {}, 12)], day)).toBe('Sim (2x)');
    expect(
      summarizeDay(
        signal('catheter-site'),
        [
          record('catheter-site', 28, { option: 'Normal' }),
          record('catheter-site', 28, { option: 'Normal' }, 10),
          record('catheter-site', 28, { option: 'Eritema' }, 12),
        ],
        day,
      ),
    ).toBe('Normal → Eritema');
  });

  it('mostra os sinais principais sempre e os demais só com lançamento', () => {
    const rows = signalRows(SIGNALS, [record('constipation', 27)], days);
    const ids = rows.map(r => r.signal.id);

    expect(ids).toContain('vomit');
    expect(ids).toContain('constipation');
    expect(ids).not.toContain('sepsis');
    expect(rows.find(r => r.signal.id === 'constipation')?.cells).toEqual(['—', 'Sim', '—']);
  });

  it('aproveita os parâmetros do Registro diário que a tabela conhece', () => {
    const records = fromDailyEntries([
      { at: iso(28), author: 'A', id: '1', parameterId: 'glycemia', value: 100 },
      { at: iso(28), author: 'A', id: '2', parameterId: 'custom:albumina', value: 3 },
    ]);

    expect(records.map(r => r.signalId)).toEqual(['glycemia']);
  });

  it('lista o último exame e o anterior, sem os do futuro, os mais recentes primeiro', () => {
    const exam = (name: string, d: number, value: number, unit?: string): Parameters<typeof examRows>[0][number] => ({
      at: iso(d),
      author: 'A',
      id: `${name}${d}`,
      parameterId: `custom:${name}`,
      parameterLabel: name,
      unit,
      value,
    });
    const rows = examRows(
      [
        exam('Albumina', 20, 2.8),
        exam('Fósforo', 28, 2.2, 'mg/dL'),
        exam('Fósforo', 26, 3.1, 'mg/dL'),
        exam('Fósforo', 29, 9),
        { at: iso(28), author: 'A', id: 'g', parameterId: 'glycemia', value: 1 },
      ],
      day,
    );

    expect(rows.map(r => [r.name, r.previous, r.latest, r.unit])).toEqual([
      ['Fósforo', 3.1, 2.2, 'mg/dL'],
      ['Albumina', null, 2.8, ''],
    ]);
  });

  it('resume o grau por local nos três dias e a tendência', () => {
    const device: Device = { id: 'd', insertedAt: iso(1), kind: 'SNE', sites: ['a', 'b', 'c', 'e'] };
    const assessment = (site: string, d: number, grade: number, hour = 8): DeviceAssessment => ({
      at: iso(d, hour),
      author: 'A',
      deviceId: 'd',
      findings: {},
      grade,
      id: `${site}${d}${hour}`,
      site,
    });
    const result = siteSummaries(
      device,
      [
        assessment('a', 26, 0),
        assessment('a', 28, 3, 7),
        assessment('a', 28, 2, 12),
        assessment('b', 27, 2),
        assessment('b', 28, 1),
        assessment('c', 27, 1),
        assessment('c', 28, 1),
        assessment('e', 28, 1),
      ],
      days,
    );

    expect(result.map(r => r.trend)).toEqual(['Piorando', 'Melhorando', 'Estável', '']);
    expect(result[0].grades).toEqual(['0', '—', '2']);
  });
});
