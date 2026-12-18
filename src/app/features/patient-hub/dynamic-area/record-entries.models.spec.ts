import {
  ENTRY_SCHEMAS,
  entryNumber,
  entrySchemaOf,
  entrySeries,
  lastEntries,
  type RecordEntry,
} from './record-entries.models';

const entry = (id: string, day: string, fields: Record<string, string>, time: string | null = null): RecordEntry => ({
  author: 'Enf. Ana',
  day,
  fields,
  id,
  note: null,
  time,
});

describe('record-entries.models', () => {
  it('conhece o esquema dos tipos com entradas e não dos demais', () => {
    expect(entrySchemaOf('glycemia')?.lines.map(l => l.key)).toEqual(['min', 'max']);
    expect(entrySchemaOf('weight')).toBeNull();
    expect(Object.keys(ENTRY_SCHEMAS).length).toBeGreaterThan(5);
  });

  it('lê número com vírgula e ignora o que não é número', () => {
    expect(entryNumber(entry('1', '2026-12-14', { v: '7,5' }), 'v')).toBe(7.5);
    expect(entryNumber(entry('1', '2026-12-14', { v: 'x' }), 'v')).toBeNull();
    expect(entryNumber(entry('1', '2026-12-14', {}), 'v')).toBeNull();
    expect(entryNumber(entry('1', '2026-12-14', { v: ' ' }), 'v')).toBeNull();
  });

  it('a série tem um ponto por dia (o último valor do dia), do mais antigo ao mais novo', () => {
    const list = [
      entry('1', '2026-12-14', { v: '10' }, '08:00'),
      entry('2', '2026-12-14', { v: '12' }, '20:00'),
      entry('3', '2026-12-13', { v: '9' }),
      entry('4', '2026-12-12', { v: 'x' }),
    ];

    expect(entrySeries(list, 'v', null, undefined)).toEqual([
      { label: '13/12', value: 9 },
      { label: '14/12', value: 12 },
    ]);
  });

  it('separa a série por lado quando o tipo pede', () => {
    const list = [
      entry('1', '2026-12-13', { side: 'Direito', v: '30' }),
      entry('2', '2026-12-13', { side: 'Esquerdo', v: '28' }),
      entry('3', '2026-12-14', { side: 'Direito', v: '31' }),
    ];

    expect(entrySeries(list, 'v', 'Direito', 'side')).toEqual([
      { label: '13/12', value: 30 },
      { label: '14/12', value: 31 },
    ]);

    expect(entrySeries(list, 'v', 'Esquerdo', 'side')).toEqual([{ label: '13/12', value: 28 }]);
  });

  it('os últimos N registros vêm do mais recente ao mais antigo', () => {
    const list = [
      entry('1', '2026-12-12', {}),
      entry('2', '2026-12-14', {}, '08:00'),
      entry('3', '2026-12-14', {}, '20:00'),
    ];

    expect(lastEntries(list, 2).map(e => e.id)).toEqual(['3', '2']);
  });
});
