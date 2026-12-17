import {
  COLUMN_COUNT,
  type DynamicGroup,
  type DynamicRecord,
  FIXED_ITEMS,
  type FixedItem,
  type LayoutColumns,
  MAX_GROUPS,
  MAX_RECORDS_PER_GROUP,
  type TileSize,
} from './dynamic-layout.models';

/**
 * Operações puras da estrutura (grupos e registros). Cada uma devolve uma lista nova; quando a regra não permite (limite,
 * id inexistente), devolve a **mesma** lista, para quem chama poder comparar por referência.
 */

export const canAddGroup = (groups: readonly DynamicGroup[]): boolean => groups.length < MAX_GROUPS;

export const canAddRecord = (group: DynamicGroup): boolean => group.records.length < MAX_RECORDS_PER_GROUP;

const mapGroup = (
  groups: readonly DynamicGroup[],
  id: string,
  change: (group: DynamicGroup) => DynamicGroup,
): readonly DynamicGroup[] => groups.map(g => (g.id === id ? change(g) : g));

const clamp = (index: number, length: number): number => Math.max(0, Math.min(index, length));

const insertAt = <T>(items: readonly T[], item: T, index: number): readonly T[] => {
  const at = clamp(index, items.length);

  return [...items.slice(0, at), item, ...items.slice(at)];
};

export function addGroup(groups: readonly DynamicGroup[], group: DynamicGroup): readonly DynamicGroup[] {
  return canAddGroup(groups) ? [...groups, group] : groups;
}

/** Título vazio mantém o anterior. */
export function renameGroup(groups: readonly DynamicGroup[], id: string, title: string): readonly DynamicGroup[] {
  const clean = title.trim();

  return clean === '' ? groups : mapGroup(groups, id, g => ({ ...g, title: clean }));
}

export function removeGroup(
  groups: readonly DynamicGroup[],
  id: string,
): { readonly groups: readonly DynamicGroup[]; readonly removed: DynamicGroup | null } {
  const removed = groups.find(g => g.id === id) ?? null;

  return removed === null ? { groups, removed } : { groups: groups.filter(g => g.id !== id), removed };
}

export function addRecord(
  groups: readonly DynamicGroup[],
  groupId: string,
  record: DynamicRecord,
): readonly DynamicGroup[] {
  const group = groups.find(g => g.id === groupId);

  if (group === undefined || !canAddRecord(group)) {
    return groups;
  }

  return mapGroup(groups, groupId, g => ({ ...g, records: [...g.records, record] }));
}

export function removeRecord(groups: readonly DynamicGroup[], recordId: string): readonly DynamicGroup[] {
  return groups.map(g =>
    g.records.some(r => r.id === recordId) ? { ...g, records: g.records.filter(r => r.id !== recordId) } : g,
  );
}

/** Move o registro para a posição `toIndex` do grupo de destino (o mesmo ou outro). Grupo de destino cheio = sem efeito. */
export function moveRecord(
  groups: readonly DynamicGroup[],
  recordId: string,
  toGroupId: string,
  toIndex: number,
): readonly DynamicGroup[] {
  const from = groups.find(g => g.records.some(r => r.id === recordId));
  const to = groups.find(g => g.id === toGroupId);
  const record = from?.records.find(r => r.id === recordId);

  if (from === undefined || to === undefined || record === undefined) {
    return groups;
  }
  if (from.id !== to.id && !canAddRecord(to)) {
    return groups;
  }
  const without = groups.map(g => (g.id === from.id ? { ...g, records: g.records.filter(r => r.id !== recordId) } : g));

  return mapGroup(without, toGroupId, g => ({ ...g, records: insertAt(g.records, record, toIndex) }));
}

export function moveGroup(groups: readonly DynamicGroup[], groupId: string, toIndex: number): readonly DynamicGroup[] {
  const group = groups.find(g => g.id === groupId);

  if (group === undefined) {
    return groups;
  }

  return insertAt(
    groups.filter(g => g.id !== groupId),
    group,
    toIndex,
  );
}

export function resizeRecord(
  groups: readonly DynamicGroup[],
  recordId: string,
  size: TileSize,
): readonly DynamicGroup[] {
  return groups.map(g =>
    g.records.some(r => r.id === recordId)
      ? { ...g, records: g.records.map(r => (r.id === recordId ? { ...r, size } : r)) }
      : g,
  );
}

/** Grava o valor do registro numa data (AAAA-MM-DD); valor vazio apaga o valor daquela data. */
export function setRecordValue(
  groups: readonly DynamicGroup[],
  recordId: string,
  day: string,
  value: string,
): readonly DynamicGroup[] {
  const clean = value.trim();

  return groups.map(g =>
    g.records.some(r => r.id === recordId)
      ? {
          ...g,
          records: g.records.map(r => {
            if (r.id !== recordId) {
              return r;
            }
            const values = Object.fromEntries(Object.entries(r.values).filter(([d]) => d !== day));

            return { ...r, values: clean === '' ? values : { ...values, [day]: clean } };
          }),
        }
      : g,
  );
}

/**
 * Valor do registro numa data: o último informado até ela. Registro inserido depois dessa data não tem valor nela (`null`,
 * "sem dado"), mas continua no layout.
 */
export function valueOn(record: DynamicRecord, day: string): string | null {
  const days = Object.keys(record.values)
    .filter(d => d <= day)
    .sort((a, b) => a.localeCompare(b));
  const last = days.at(-1);

  return last === undefined ? null : record.values[last];
}

/** Resumo, em português, da diferença entre duas estruturas (histórico de versões). */
export function summarizeChange(before: readonly DynamicGroup[], after: readonly DynamicGroup[]): string {
  const parts: string[] = [];
  const ids = (groups: readonly DynamicGroup[]): string[] => groups.map(g => g.id);
  const recordIds = (groups: readonly DynamicGroup[]): string[] => groups.flatMap(g => g.records.map(r => r.id));
  const count = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;
  const diff = (a: readonly string[], b: readonly string[]): number => b.filter(id => !a.includes(id)).length;
  const addedGroups = diff(ids(before), ids(after));
  const removedGroups = diff(ids(after), ids(before));
  const addedRecords = diff(recordIds(before), recordIds(after));
  const removedRecords = diff(recordIds(after), recordIds(before));
  const renamed = after.filter(g => before.some(b => b.id === g.id && b.title !== g.title)).length;

  if (addedGroups > 0) {
    parts.push(`${count(addedGroups, 'grupo criado', 'grupos criados')}`);
  }
  if (removedGroups > 0) {
    parts.push(`${count(removedGroups, 'grupo apagado', 'grupos apagados')}`);
  }
  if (renamed > 0) {
    parts.push(`${count(renamed, 'grupo renomeado', 'grupos renomeados')}`);
  }
  if (addedRecords > 0) {
    parts.push(`${count(addedRecords, 'registro adicionado', 'registros adicionados')}`);
  }
  if (removedRecords > 0) {
    parts.push(`${count(removedRecords, 'registro apagado', 'registros apagados')}`);
  }

  return parts.length > 0 ? parts.join(', ') : 'Organização da tela alterada';
}

/** Coluna padrão de cada card fixo (índice 0 a 2). */
const FIXED_HOME: Readonly<Record<FixedItem, number>> = {
  diagnosis: 0,
  evolutions: 2,
  'follow-up': 1,
  messages: 2,
  patient: 0,
};

/** Colunas de um paciente novo: paciente e diagnóstico à esquerda, grupos no meio, evoluções e mensagens à direita. */
export function defaultColumns(groupIds: readonly string[]): LayoutColumns {
  return [
    ['patient', 'diagnosis'],
    [...groupIds, 'follow-up'],
    ['evolutions', 'messages'],
  ];
}

/**
 * Deixa as colunas coerentes com os grupos: tira o que não existe mais, tira repetidos, devolve ao lugar padrão o card
 * fixo que faltar e põe no fim da coluna do meio o grupo que ainda não tem lugar (ex.: grupo recém-criado).
 */
export function normalizeColumns(columns: LayoutColumns | undefined, groupIds: readonly string[]): LayoutColumns {
  const known = new Set<string>([...FIXED_ITEMS, ...groupIds]);
  const seen = new Set<string>();
  const result: string[][] = Array.from({ length: COLUMN_COUNT }, (_, i) =>
    (columns?.[i] ?? []).filter(id => {
      const keep = known.has(id) && !seen.has(id);

      seen.add(id);

      return keep;
    }),
  );

  for (const id of FIXED_ITEMS) {
    if (!seen.has(id)) {
      result[FIXED_HOME[id]].push(id);
    }
  }
  const middle = result[1];

  for (const id of groupIds) {
    if (!seen.has(id)) {
      middle.splice(Math.max(0, middle.length - (middle.includes('follow-up') ? 1 : 0)), 0, id);
    }
  }

  return result;
}

/** Leva um item (grupo) para a posição `toIndex` da coluna `toColumn`, entre quaisquer outros cards. */
export function moveItem(columns: LayoutColumns, itemId: string, toColumn: number, toIndex: number): LayoutColumns {
  if (toColumn < 0 || toColumn >= columns.length || !columns.some(c => c.includes(itemId))) {
    return columns;
  }
  const without = columns.map(c => c.filter(id => id !== itemId));

  return without.map((c, i) => (i === toColumn ? insertAt(c, itemId, toIndex) : c));
}
