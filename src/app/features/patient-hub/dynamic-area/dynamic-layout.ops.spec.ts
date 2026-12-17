import { type DynamicGroup, type DynamicRecord, MAX_GROUPS, MAX_RECORDS_PER_GROUP } from './dynamic-layout.models';
import {
  addGroup,
  addRecord,
  canAddGroup,
  canAddRecord,
  defaultColumns,
  moveGroup,
  moveItem,
  moveRecord,
  normalizeColumns,
  removeGroup,
  removeRecord,
  renameGroup,
  resizeRecord,
  setRecordValue,
  summarizeChange,
  valueOn,
} from './dynamic-layout.ops';

const rec = (id: string, values: Record<string, string> = {}): DynamicRecord => ({
  id,
  ranges: [],
  size: 25,
  title: id,
  typeId: 'free',
  unit: '',
  values,
});
const grp = (id: string, ...records: DynamicRecord[]): DynamicGroup => ({ id, records, title: id });
const ids = (g: DynamicGroup): string[] => g.records.map(r => r.id);

describe('dynamic-layout.ops', () => {
  it('limita a quantidade de grupos', () => {
    const full = Array.from({ length: MAX_GROUPS }, (_, i) => grp(`g${i}`));

    expect(canAddGroup(full)).toBeFalse();
    expect(addGroup(full, grp('x'))).toBe(full);
    expect(addGroup([grp('a')], grp('b')).map(g => g.id)).toEqual(['a', 'b']);
  });

  it('limita a quantidade de registros por grupo', () => {
    const full = grp('g', ...Array.from({ length: MAX_RECORDS_PER_GROUP }, (_, i) => rec(`r${i}`)));
    const groups = [full];

    expect(canAddRecord(full)).toBeFalse();
    expect(addRecord(groups, 'g', rec('x'))).toBe(groups);
    expect(addRecord(groups, 'inexistente', rec('x'))).toBe(groups);
    expect(ids(addRecord([grp('g', rec('a'))], 'g', rec('b'))[0])).toEqual(['a', 'b']);
  });

  it('renomeia o grupo e ignora título vazio', () => {
    const groups = [grp('a')];

    expect(renameGroup(groups, 'a', '  Metas  ')[0].title).toBe('Metas');
    expect(renameGroup(groups, 'a', '   ')).toBe(groups);
  });

  it('apaga o grupo devolvendo o que saiu', () => {
    const groups = [grp('a', rec('r')), grp('b')];
    const result = removeGroup(groups, 'a');

    expect(result.groups.map(g => g.id)).toEqual(['b']);
    expect(result.removed?.records.length).toBe(1);
    expect(removeGroup(groups, 'z')).toEqual({ groups, removed: null });
  });

  it('apaga um registro', () => {
    const groups = [grp('a', rec('r1'), rec('r2')), grp('b', rec('r3'))];
    const next = removeRecord(groups, 'r2');

    expect(ids(next[0])).toEqual(['r1']);
    expect(next[1]).toBe(groups[1]);
  });

  it('move um registro dentro do grupo', () => {
    const groups = [grp('a', rec('r1'), rec('r2'), rec('r3'))];

    expect(ids(moveRecord(groups, 'r1', 'a', 2)[0])).toEqual(['r2', 'r3', 'r1']);
    expect(ids(moveRecord(groups, 'r3', 'a', 0)[0])).toEqual(['r3', 'r1', 'r2']);
    expect(ids(moveRecord(groups, 'r1', 'a', 99)[0])).toEqual(['r2', 'r3', 'r1']);
    expect(ids(moveRecord(groups, 'r1', 'a', -5)[0])).toEqual(['r1', 'r2', 'r3']);
  });

  it('move um registro para outro grupo', () => {
    const groups = [grp('a', rec('r1'), rec('r2')), grp('b', rec('r3'))];
    const next = moveRecord(groups, 'r1', 'b', 0);

    expect(ids(next[0])).toEqual(['r2']);
    expect(ids(next[1])).toEqual(['r1', 'r3']);
  });

  it('não move para um grupo cheio nem com ids inexistentes', () => {
    const full = grp('b', ...Array.from({ length: MAX_RECORDS_PER_GROUP }, (_, i) => rec(`f${i}`)));
    const groups = [grp('a', rec('r1')), full];

    expect(moveRecord(groups, 'r1', 'b', 0)).toBe(groups);
    expect(moveRecord(groups, 'nada', 'b', 0)).toBe(groups);
    expect(moveRecord(groups, 'r1', 'nada', 0)).toBe(groups);
  });

  it('reordena grupos', () => {
    const groups = [grp('a'), grp('b'), grp('c')];

    expect(moveGroup(groups, 'a', 2).map(g => g.id)).toEqual(['b', 'c', 'a']);
    expect(moveGroup(groups, 'c', 0).map(g => g.id)).toEqual(['c', 'a', 'b']);
    expect(moveGroup(groups, 'z', 0)).toBe(groups);
  });

  it('troca o tamanho do registro', () => {
    const groups = [grp('a', rec('r1'), rec('r2')), grp('b')];
    const next = resizeRecord(groups, 'r2', 75);

    expect(next[0].records.map(r => r.size)).toEqual([25, 75]);
    expect(next[1]).toBe(groups[1]);
  });

  it('grava e apaga o valor de uma data', () => {
    const groups = [grp('a', rec('r1')), grp('b', rec('r2'))];
    const set = setRecordValue(groups, 'r1', '2026-05-28', ' 51,0 ');

    expect(set[0].records[0].values).toEqual({ '2026-05-28': '51,0' });
    expect(set[1]).toBe(groups[1]);
    expect(setRecordValue(set, 'r1', '2026-05-28', ' ')[0].records[0].values).toEqual({});
  });

  it('devolve o último valor até a data e "sem dado" antes da primeira medição', () => {
    const r = rec('peso', { '2026-05-20': '50,4', '2026-05-28': '51,0' });

    expect(valueOn(r, '2026-05-28')).toBe('51,0');
    expect(valueOn(r, '2026-05-25')).toBe('50,4');
    expect(valueOn(r, '2026-05-19')).toBeNull();
    expect(valueOn(rec('novo'), '2026-05-28')).toBeNull();
  });

  describe('summarizeChange', () => {
    const before = [grp('a', rec('r1')), grp('b')];

    it('descreve grupos e registros criados', () => {
      const after = [...before, grp('c', rec('r2'))];

      expect(summarizeChange(before, after)).toBe('1 grupo criado, 1 registro adicionado');
    });

    it('descreve apagados e renomeados no plural', () => {
      const after = [{ ...grp('a'), title: 'Novo' }];

      expect(summarizeChange([...before, grp('c')], after)).toBe(
        '2 grupos apagados, 1 grupo renomeado, 1 registro apagado',
      );

      expect(
        summarizeChange([grp('a', rec('x'), rec('y')), grp('b'), grp('c')], [grp('a'), grp('d'), grp('e')]),
      ).toContain('2 grupos criados');
    });

    it('descreve vários registros adicionados e a simples reordenação', () => {
      expect(summarizeChange([grp('a')], [grp('a', rec('x'), rec('y'))])).toBe('2 registros adicionados');
      expect(summarizeChange(before, [before[1], before[0]])).toBe('Organização da tela alterada');
    });
  });

  describe('colunas', () => {
    it('o padrão põe paciente e diagnóstico à esquerda, grupos no meio e evoluções à direita', () => {
      expect(defaultColumns(['a', 'b'])).toEqual([
        ['patient', 'diagnosis'],
        ['a', 'b', 'follow-up'],
        ['evolutions', 'messages'],
      ]);
    });

    it('normaliza: tira o que não existe e repetidos, devolve cards fixos e põe grupo novo antes do acompanhamento', () => {
      const cols = normalizeColumns([['patient', 'x', 'patient'], ['a', 'follow-up'], []], ['a', 'b']);

      expect(cols[0]).toEqual(['patient', 'diagnosis']);
      expect(cols[1]).toEqual(['a', 'b', 'follow-up']);
      expect(cols[2]).toEqual(['evolutions', 'messages']);
    });

    it('sem colunas guardadas, monta as padrão', () => {
      expect(normalizeColumns(undefined, ['a'])).toEqual(defaultColumns(['a']));
    });

    it('move um grupo para outra coluna, entre quaisquer cards', () => {
      const cols = defaultColumns(['a']);

      expect(moveItem(cols, 'a', 0, 1)[0]).toEqual(['patient', 'a', 'diagnosis']);
      expect(moveItem(cols, 'a', 2, 2)[2]).toEqual(['evolutions', 'messages', 'a']);
      expect(moveItem(cols, 'a', 0, 1)[1]).toEqual(['follow-up']);
    });

    it('recusa coluna inexistente ou item desconhecido', () => {
      const cols = defaultColumns(['a']);

      expect(moveItem(cols, 'a', 5, 0)).toBe(cols);
      expect(moveItem(cols, 'zz', 0, 0)).toBe(cols);
    });
  });
});
