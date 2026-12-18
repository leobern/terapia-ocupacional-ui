/** Entrada de um card num dia: várias por dia, campos nomeados, com quem registrou e a hora (RN-011). */
export interface RecordEntry {
  readonly id: string;
  /** AAAA-MM-DD */
  readonly day: string;
  /** HH:mm, opcional */
  readonly time: string | null;
  readonly fields: Readonly<Record<string, string>>;
  readonly note: string | null;
  readonly author: string;
}

export type EntryFieldKind = 'number' | 'select';

export interface EntryField {
  readonly key: string;
  readonly label: string;
  readonly kind: EntryFieldKind;
  readonly unit?: string;
  /** Lista de opções (`select`); a primeira é a padrão. */
  readonly options?: readonly string[];
  /** O campo precisa de valor para registrar. */
  readonly required?: boolean;
}

/** Linha do gráfico: um campo numérico do esquema, com o rótulo exibido. */
export interface EntryLine {
  readonly key: string;
  readonly label: string;
}

/** Como um tipo de card registra e mostra suas entradas (o que abre ao tocar no card). */
export interface EntrySchema {
  readonly fields: readonly EntryField[];
  /** Campos numéricos desenhados no gráfico (uma linha cada); sem gráfico = só a lista. */
  readonly lines: readonly EntryLine[];
  /** Campo cujo valor separa as linhas por lado (handgrip, panturrilha...). Vazio = não separa. */
  readonly sideField?: string;
  /** Faixa de referência desenhada no gráfico. */
  readonly reference?: readonly [number, number];
  readonly referenceLabel?: string;
  readonly unit: string;
  /** Texto do estado vazio, por frase única (regra global: sem dado, sem "Sem dados"). */
  readonly emptyText: string;
  /** Rótulo do chip verde de salvar; padrão "Registrar". */
  readonly actionLabel?: string;
}

const SIDES = ['Direito', 'Esquerdo'] as const;
const PRESENCE = ['Ausente', 'Presente'] as const;
/** Item não preenchido = "não avaliado" (nunca vira "sem alteração" por padrão). */
const CONDITION = ['Não avaliado', 'Sem alteração', 'Alterado'] as const;

/** Esquemas por `typeId` do catálogo; tipo sem esquema segue no fluxo de valor simples. */
export const ENTRY_SCHEMAS: Readonly<Record<string, EntrySchema>> = {
  arm: {
    emptyText: 'Circunferência braquial ainda não registrada.',
    fields: [
      { key: 'side', kind: 'select', label: 'Lado', options: SIDES, required: true },
      { key: 'value', kind: 'number', label: 'Medida', required: true, unit: 'cm' },
    ],
    lines: [{ key: 'value', label: 'Medida' }],
    sideField: 'side',
    unit: 'cm',
  },
  bowel: {
    emptyText: 'Hábito intestinal ainda não registrado.',
    fields: [
      { key: 'count', kind: 'number', label: 'Evacuações', required: true },
      { key: 'liquid', kind: 'number', label: 'Líquidas' },
      { key: 'ostomy', kind: 'number', label: 'Ostomia (mL)', unit: 'mL' },
    ],
    lines: [{ key: 'count', label: 'Evacuações' }],
    unit: '',
  },
  calf: {
    emptyText: 'Panturrilha ainda não registrada.',
    fields: [
      { key: 'side', kind: 'select', label: 'Lado', options: SIDES, required: true },
      { key: 'value', kind: 'number', label: 'Medida', required: true, unit: 'cm' },
    ],
    lines: [{ key: 'value', label: 'Medida' }],
    sideField: 'side',
    unit: 'cm',
  },
  device: {
    actionLabel: 'Registrar avaliação',
    emptyText: 'Dispositivo ainda não avaliado.',
    fields: [
      { key: 'site', kind: 'select', label: 'Local', options: ['Nasal', 'Oral', 'Abdominal', 'Venoso central'] },
      { key: 'skin', kind: 'select', label: 'Pele', options: CONDITION },
      { key: 'fixation', kind: 'select', label: 'Fixação', options: CONDITION },
      { key: 'positioning', kind: 'select', label: 'Posicionamento', options: CONDITION },
      { key: 'patency', kind: 'select', label: 'Perviedade', options: CONDITION },
      { key: 'integrity', kind: 'select', label: 'Integridade', options: CONDITION },
      { key: 'next', kind: 'select', label: 'Próxima reavaliação', options: ['24 h', '48 h', '7 dias', 'Encerrar'] },
    ],
    lines: [],
    unit: '',
  },
  diuresis: {
    emptyText: 'Diurese ainda não registrada.',
    fields: [
      { key: 'period', kind: 'select', label: 'Período', options: ['Dia', '6/6 h', '8/8 h', '12/12 h'] },
      { key: 'value', kind: 'number', label: 'Volume', required: true, unit: 'mL' },
    ],
    lines: [{ key: 'value', label: 'Volume' }],
    unit: 'mL',
  },
  glycemia: {
    emptyText: 'Glicemia capilar ainda não registrada.',
    fields: [
      { key: 'min', kind: 'number', label: 'Mínima', required: true, unit: 'mg/dL' },
      { key: 'max', kind: 'number', label: 'Máxima', required: true, unit: 'mg/dL' },
    ],
    lines: [
      { key: 'min', label: 'Mínima' },
      { key: 'max', label: 'Máxima' },
    ],
    reference: [70, 180],
    referenceLabel: 'Faixa-alvo',
    unit: 'mg/dL',
  },
  handgrip: {
    emptyText: 'Handgrip ainda não registrado.',
    fields: [
      { key: 'side', kind: 'select', label: 'Lado', options: SIDES, required: true },
      { key: 'value', kind: 'number', label: 'Força', required: true, unit: 'kgf' },
    ],
    lines: [{ key: 'value', label: 'Força' }],
    sideField: 'side',
    unit: 'kgf',
  },
  received: {
    emptyText: 'Volume recebido ainda não registrado.',
    fields: [
      { key: 'value', kind: 'number', label: 'Recebido', required: true, unit: 'mL' },
      {
        key: 'reason',
        kind: 'select',
        label: 'Motivo da diferença',
        options: ['Sem diferença', 'Pausa', 'Intolerância', 'Jejum para exame', 'Outro'],
      },
    ],
    lines: [{ key: 'value', label: 'Recebido' }],
    unit: 'mL',
  },
  phosphorus: {
    emptyText: 'Fósforo ainda não coletado.',
    fields: [{ key: 'value', kind: 'number', label: 'Resultado', required: true, unit: 'mg/dL' }],
    lines: [{ key: 'value', label: 'Resultado' }],
    reference: [2.5, 4.5],
    referenceLabel: 'Referência',
    unit: 'mg/dL',
  },
  tolerance: {
    emptyText: 'Tolerância ainda não registrada.',
    fields: [
      { key: 'distension', kind: 'select', label: 'Distensão', options: PRESENCE },
      { key: 'nausea', kind: 'select', label: 'Náuseas', options: PRESENCE },
      { key: 'vomiting', kind: 'select', label: 'Vômitos', options: PRESENCE },
      { key: 'pain', kind: 'select', label: 'Dor abdominal', options: PRESENCE },
    ],
    lines: [],
    unit: '',
  },
  sng: {
    emptyText: 'Débito de SNG ainda não registrado.',
    fields: [
      { key: 'period', kind: 'select', label: 'Período', options: ['Dia', '6/6 h', '8/8 h', '12/12 h'] },
      { key: 'value', kind: 'number', label: 'Débito', required: true, unit: 'mL' },
    ],
    lines: [{ key: 'value', label: 'Débito' }],
    unit: 'mL',
  },
};

export function entrySchemaOf(typeId: string): EntrySchema | null {
  return ENTRY_SCHEMAS[typeId] ?? null;
}

/** Valor numérico de um campo da entrada, ou `null`. */
export function entryNumber(entry: RecordEntry, key: string): number | null {
  const raw = entry.fields[key] ?? '';
  const value = raw.trim() === '' ? Number.NaN : Number(raw.replace(',', '.'));

  return Number.isFinite(value) ? value : null;
}

/** Dia mais antigo → mais novo; entradas do mesmo dia (e lado) viram um ponto: o último valor do dia. */
export function entrySeries(
  entries: readonly RecordEntry[],
  key: string,
  side: string | null,
  sideField: string | undefined,
): readonly { readonly label: string; readonly value: number }[] {
  const perDay = new Map<string, number>();

  for (const entry of entries.toSorted((a, b) => `${a.day}${a.time ?? ''}`.localeCompare(`${b.day}${b.time ?? ''}`))) {
    const value = entryNumber(entry, key);

    if (value === null || (sideField !== undefined && side !== null && entry.fields[sideField] !== side)) {
      continue;
    }
    perDay.set(entry.day, value);
  }

  return [...perDay.entries()]
    .toSorted(([a], [b]) => a.localeCompare(b))
    .map(([day, value]) => ({ label: `${day.slice(8, 10)}/${day.slice(5, 7)}`, value }));
}

/** Os últimos N registros (não N dias), do mais recente ao mais antigo. */
export function lastEntries(entries: readonly RecordEntry[], count: number): readonly RecordEntry[] {
  return entries.toSorted((a, b) => `${b.day}${b.time ?? ''}`.localeCompare(`${a.day}${a.time ?? ''}`)).slice(0, count);
}

/**
 * Resumo da avaliação de um dispositivo: "Nasal · sem alteração" ou "Nasal · alterado: pele, fixação (+2)". Item não
 * avaliado não entra; sem nenhum item avaliado, "não avaliado".
 */
export function deviceSummary(entry: RecordEntry, fields: readonly EntryField[]): string {
  const site = entry.fields['site'] ?? '';
  const items = fields.filter(f => f.options?.includes('Alterado') === true);
  const altered = items.filter(f => entry.fields[f.key] === 'Alterado').map(f => f.label.toLowerCase());
  const assessed = items.filter(f => (entry.fields[f.key] ?? 'Não avaliado') !== 'Não avaliado');
  let status = `alterado: ${altered.join(', ')} (+${altered.length})`;

  if (assessed.length === 0) {
    status = 'não avaliado';
  } else if (altered.length === 0) {
    status = 'sem alteração';
  }

  return [site, status].filter(part => part !== '').join(' · ');
}
