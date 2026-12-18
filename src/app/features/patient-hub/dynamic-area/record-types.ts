import { type StatusRange } from '../clinical-assessment/clinical-assessment.models';
import { type DynamicRecord, FREE_TYPE, type TileSize } from './dynamic-layout.models';

/** Tipo pré-pronto: o sistema já sabe o título, a unidade, as faixas e o tamanho que melhor comporta o conteúdo. */
export interface RecordType {
  readonly id: string;
  readonly title: string;
  readonly unit: string;
  readonly size: TileSize;
  readonly ranges: readonly StatusRange[];
  /** Outros nomes pelos quais o tipo é reconhecido ao digitar o título de um card novo (RN-010). */
  readonly aliases?: readonly string[];
}

const range = (from: number, to: number, label: string, tone: StatusRange['tone']): StatusRange => ({
  from,
  label,
  to,
  tone,
});

/** Catálogo dos pré-prontos (faixas simuladas até o catálogo real do backend: `record_type`). */
export const RECORD_TYPES: readonly RecordType[] = [
  { id: 'tn', ranges: [], size: 50, title: 'Tipo de TN', unit: '' },
  { id: 'device', ranges: [], size: 50, title: 'Dispositivo', unit: '' },
  { id: 'weight', ranges: [], size: 25, title: 'Peso', unit: 'kg' },
  { id: 'height', ranges: [], size: 25, title: 'Altura', unit: 'cm' },
  { id: 'bmi', ranges: [], size: 25, title: 'IMC', unit: 'kg/m²' },
  {
    id: 'nrs',
    ranges: [range(0, 2, 'Sem risco', 'success'), range(3, 7, 'Em risco', 'warning')],
    size: 25,
    title: 'NRS-2002',
    unit: 'pontos',
  },
  {
    id: 'sarcf',
    ranges: [range(0, 3, 'Sem sinal', 'success'), range(4, 10, 'Sugestivo', 'alert')],
    size: 25,
    title: 'SARC-F',
    unit: 'pontos',
  },
  {
    id: 'glim',
    ranges: [
      range(0, 0, 'Sem desnutrição', 'success'),
      range(1, 1, 'Moderado', 'secondary'),
      range(2, 2, 'Grave', 'alert'),
    ],
    size: 25,
    title: 'GLIM',
    unit: '',
  },
  {
    id: 'handgrip',
    ranges: [range(0, 20, 'Baixo', 'alert'), range(21, 100, 'Adequado', 'success')],
    size: 25,
    title: 'Handgrip',
    unit: 'kgf',
  },
  {
    id: 'calf',
    ranges: [range(0, 30, 'Baixa', 'alert'), range(31, 100, 'Adequada', 'success')],
    size: 50,
    title: 'Panturrilha',
    unit: 'cm',
  },
  { id: 'arm', ranges: [], size: 50, title: 'Circunferência braquial', unit: 'cm' },
  { id: 'calorimetry', ranges: [], size: 50, title: 'Calorimetria indireta', unit: 'kcal/dia' },
  {
    id: 'glycemia',
    ranges: [
      range(0, 70, 'Abaixo do alvo', 'alert'),
      range(71, 180, 'No alvo', 'success'),
      range(181, 1000, 'Acima do alvo', 'warning'),
    ],
    aliases: ['glicemia', 'glico', 'hgt', 'dextro'],
    size: 50,
    title: 'Glicemia capilar',
    unit: 'mg/dL',
  },
  {
    aliases: ['evacuacoes', 'evacuacao', 'intestino', 'ostomia'],
    id: 'bowel',
    ranges: [],
    size: 25,
    title: 'Hábito intestinal',
    unit: 'hoje',
  },
  { id: 'diuresis', ranges: [], size: 25, title: 'Diurese', unit: 'mL' },
  { id: 'sng', ranges: [], size: 25, title: 'Débito de SNG', unit: 'mL' },
  { id: 'tolerance', ranges: [], size: 50, title: 'Tolerância', unit: '' },
  { id: 'received', ranges: [], size: 25, title: 'Recebido', unit: 'mL' },
  {
    id: 'phosphorus',
    ranges: [
      range(0, 2.4, 'Baixo', 'alert'),
      range(2.5, 4.5, 'Na referência', 'success'),
      range(4.6, 20, 'Alto', 'warning'),
    ],
    size: 25,
    title: 'Fósforo',
    unit: 'mg/dL',
  },
  { id: 'kcal-kg', ranges: [], size: 25, title: 'Calorias', unit: 'kcal/kg' },
  { id: 'kcal-day', ranges: [], size: 25, title: 'Meta calórica', unit: 'kcal/dia' },
  { id: 'prot-kg', ranges: [], size: 25, title: 'Proteína', unit: 'g/kg' },
  { id: 'prot-day', ranges: [], size: 25, title: 'Meta proteica', unit: 'g/dia' },
  { id: 'formula', ranges: [], size: 100, title: 'Fórmula', unit: '' },
  { id: 'flow', ranges: [], size: 25, title: 'Vazão', unit: 'mL/h' },
  { id: 'volume', ranges: [], size: 100, title: 'Volume', unit: 'mL/dia' },
  { id: 'schedule', ranges: [], size: 100, title: 'Horários previstos', unit: '' },
];

const MIN_MATCH_LENGTH = 3;

/** Minúsculas, sem acento e sem espaços nas pontas: "Glicêmia " e "glicemia" são o mesmo nome. */
export const normalizeName = (name: string): string =>
  name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .trim()
    .toLowerCase();

/**
 * Reconhece, pelo nome digitado, um tipo do catálogo (RN-010): o nome inteiro bate com o título ou com um apelido, ou é o
 * começo de um deles (a partir de 3 letras). Devolve o primeiro tipo que bate, na ordem do catálogo, ou `null`.
 */
export function matchType(name: string, types: readonly RecordType[] = RECORD_TYPES): RecordType | null {
  const typed = normalizeName(name);

  if (typed.length < MIN_MATCH_LENGTH) {
    return null;
  }

  return (
    types.find(type =>
      [type.title, ...(type.aliases ?? [])]
        .map(normalizeName)
        .some(known => known === typed || known.startsWith(typed)),
    ) ?? null
  );
}

export const recordTypeOf = (id: string): RecordType | null => RECORD_TYPES.find(t => t.id === id) ?? null;

/** Tipos que ainda não estão na lista de ids informada: sugestão ao adicionar registro. */
export const availableTypes = (usedTypeIds: readonly string[]): readonly RecordType[] =>
  RECORD_TYPES.filter(t => !usedTypeIds.includes(t.id));

/** Registro novo a partir de um tipo pré-pronto, sem valor ainda. */
export function recordFromType(type: RecordType, id: string): DynamicRecord {
  return { id, ranges: type.ranges, size: type.size, title: type.title, typeId: type.id, unit: type.unit, values: {} };
}

/** Registro livre (do zero): título, unidade e faixas definidos por quem cria; ocupa 25% até o usuário trocar. */
export function freeRecord(
  id: string,
  fields: { readonly title: string; readonly unit: string; readonly ranges: readonly StatusRange[] },
): DynamicRecord {
  return {
    id,
    ranges: fields.ranges,
    size: 25,
    title: fields.title.trim(),
    typeId: FREE_TYPE,
    unit: fields.unit.trim(),
    values: {},
  };
}
