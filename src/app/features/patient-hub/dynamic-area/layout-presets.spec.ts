import { MAX_GROUPS, MAX_RECORDS_PER_GROUP } from './dynamic-layout.models';
import { DEFAULT_PRESET, LAYOUT_PRESETS, layoutFromPreset } from './layout-presets';
import { availableTypes, freeRecord, RECORD_TYPES, recordFromType, recordTypeOf } from './record-types';

describe('presets e catálogo', () => {
  let n = 0;
  const newId = (): string => `id${n++}`;

  beforeEach(() => (n = 0));

  it('todo preset respeita os limites e só usa tipos do catálogo', () => {
    for (const preset of LAYOUT_PRESETS) {
      expect(preset.groups.length).toBeLessThanOrEqual(MAX_GROUPS);
      for (const group of preset.groups) {
        expect(group.typeIds.length).toBeLessThanOrEqual(MAX_RECORDS_PER_GROUP);
        for (const typeId of group.typeIds) {
          expect(recordTypeOf(typeId)).withContext(`${preset.id}/${typeId}`).not.toBeNull();
        }
      }
    }
  });

  it('monta a estrutura de um paciente a partir do preset padrão', () => {
    const layout = layoutFromPreset('p1', DEFAULT_PRESET, { at: '2026-12-14T10:00:00Z', by: 'Dra. Mariana', newId });

    expect(layout.patientId).toBe('p1');
    expect(layout.version).toBe(1);
    expect(layout.groups.map(g => g.title)).toEqual([
      'Avaliação clínica',
      'Metas nutricionais',
      'Prescrição',
      'Avaliação nutricional e funcional',
    ]);

    expect(layout.groups[0].records[0]).toEqual(
      jasmine.objectContaining({ title: 'Tipo de TN', typeId: 'tn', size: 50 }),
    );

    expect(new Set(layout.groups.flatMap(g => [g.id, ...g.records.map(r => r.id)])).size).toBe(
      layout.groups.length + layout.groups.reduce((sum, g) => sum + g.records.length, 0),
    );
  });

  it('ignora tipos desconhecidos do preset', () => {
    const layout = layoutFromPreset(
      'p1',
      { groups: [{ title: 'G', typeIds: ['tn', 'nao-existe'] }], id: 'x', title: 'X' },
      { at: 'a', by: 'b', newId },
    );

    expect(layout.groups[0].records.map(r => r.typeId)).toEqual(['tn']);
  });

  it('sugere só os tipos que ainda não estão na tela', () => {
    expect(availableTypes(['tn', 'device']).some(t => t.id === 'tn')).toBeFalse();
    expect(availableTypes([]).length).toBe(RECORD_TYPES.length);
  });

  it('cria registros pré-pronto e livre sem valor', () => {
    const type = RECORD_TYPES.find(t => t.id === 'weight') ?? RECORD_TYPES[0];

    expect(recordFromType(type, 'r1')).toEqual(
      jasmine.objectContaining({ id: 'r1', typeId: 'weight', unit: 'kg', values: {} }),
    );

    expect(freeRecord('r2', { ranges: [], title: ' Diurese ', unit: ' mL ' })).toEqual(
      jasmine.objectContaining({ size: 25, title: 'Diurese', typeId: 'free', unit: 'mL' }),
    );

    expect(recordTypeOf('nada')).toBeNull();
  });
});
