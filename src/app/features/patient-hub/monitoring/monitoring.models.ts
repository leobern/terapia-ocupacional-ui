import { dayKey, ParameterEntry } from '../daily-record/daily-record.models';

/** Como o sinal é registrado e resumido por dia. */
export type SignalType = 'volume' | 'episode' | 'measure' | 'inspection' | 'event';
export type SignalRoute = 'NE' | 'NP' | 'any';

export interface SignalDefinition {
  readonly id: string;
  readonly label: string;
  readonly type: SignalType;
  readonly route: SignalRoute;
  readonly unit?: string;
  readonly options?: readonly string[];
  /** Aparece na tabela mesmo sem lançamento (mostra "—"). */
  readonly core?: boolean;
  /** Evento grave: destaque no topo da seção. */
  readonly critical?: boolean;
  /** Já existe no Registro diário (FT-004-7): é gravado lá, para haver uma fonte só. */
  readonly daily?: boolean;
}

export const SIGNALS: readonly SignalDefinition[] = [
  { core: true, id: 'infusion', label: 'Volume infundido', route: 'any', type: 'volume', unit: 'mL' },
  { core: true, id: 'residue', label: 'Resíduo gástrico', route: 'NE', type: 'volume', unit: 'mL' },
  { core: true, daily: true, id: 'diuresis', label: 'Diurese', route: 'any', type: 'volume', unit: 'mL' },
  { daily: true, id: 'ileostomy', label: 'Débito de ileostomia', route: 'any', type: 'volume', unit: 'mL' },
  { core: true, daily: true, id: 'glycemia', label: 'Glicemia', route: 'any', type: 'measure', unit: 'mg/dL' },
  { daily: true, id: 'bowel', label: 'Evacuações', route: 'any', type: 'episode' },
  { core: true, id: 'diarrhea', label: 'Diarreia', route: 'any', type: 'episode' },
  { core: true, id: 'vomit', label: 'Vômitos', route: 'any', type: 'episode' },
  { core: true, id: 'interruption', label: 'Interrupção da infusão', route: 'any', type: 'episode' },
  { id: 'tube-pass', label: 'Passagens de sonda', route: 'NE', type: 'episode' },
  { id: 'tube-out', label: 'Saída espontânea da sonda', route: 'NE', type: 'episode' },
  { id: 'catheter-insert', label: 'Inserções de cateter', route: 'NP', type: 'episode' },
  {
    id: 'catheter-site',
    label: 'Inserção do cateter',
    options: ['Normal', 'Eritema', 'Purulento'],
    route: 'NP',
    type: 'inspection',
  },
  { id: 'abdominal-distension', label: 'Distensão abdominal', route: 'any', type: 'event' },
  { id: 'abdominal-pain', label: 'Dor abdominal', route: 'any', type: 'event' },
  { id: 'constipation', label: 'Constipação', route: 'any', type: 'event' },
  { id: 'tube-obstruction', label: 'Obstrução da sonda', route: 'NE', type: 'event' },
  { id: 'tube-swap', label: 'Troca da sonda', route: 'NE', type: 'event' },
  { critical: true, id: 'bronchoaspiration', label: 'Broncoaspiração', route: 'NE', type: 'event' },
  { critical: true, id: 'displacement', label: 'Deslocamento do dispositivo', route: 'NE', type: 'event' },
  { critical: true, id: 'peritonitis', label: 'Suspeita de peritonite', route: 'NE', type: 'event' },
  { id: 'catheter-obstruction', label: 'Obstrução do cateter', route: 'NP', type: 'event' },
  { id: 'catheter-swap', label: 'Troca do cateter', route: 'NP', type: 'event' },
  { id: 'catheter-removal', label: 'Retirada do acesso', route: 'NP', type: 'event' },
  { id: 'contamination', label: 'Contaminação da solução', route: 'NP', type: 'event' },
  { critical: true, id: 'sepsis', label: 'Sepse', route: 'NP', type: 'event' },
  { id: 'other', label: 'Outra intercorrência', route: 'any', type: 'event' },
];

/** Lançamento de um sinal: número (volume, episódio, medida), opção (inspeção) ou ocorrência com nota. */
export interface SignalRecord {
  readonly id: string;
  readonly signalId: string;
  /** ISO 8601 */
  readonly at: string;
  readonly author: string;
  readonly value?: number;
  readonly option?: string;
  readonly note?: string;
}

export type NewSignalRecord = Omit<SignalRecord, 'id'>;

export const NOT_RECORDED = '—';

/** Sinais da via do paciente. Sem via reconhecida, mostra todos; na via mista, os dois grupos. */
export function signalsForRoute(tnType: string): readonly SignalDefinition[] {
  const enteral = tnType.includes('NE');
  const parenteral = tnType.includes('NP');

  if (!enteral && !parenteral) {
    return SIGNALS;
  }

  return SIGNALS.filter(s => s.route === 'any' || (s.route === 'NE' ? enteral : parenteral));
}

/** Os três dias comparados: anteontem, ontem e o dia escolhido. */
export function comparisonDays(day: Date): readonly Date[] {
  return [2, 1, 0].map(back => new Date(day.getFullYear(), day.getMonth(), day.getDate() - back));
}

const formatted = (v: number): string => v.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

/** Resumo de um sinal num dia. "—" é "não registrado", diferente de zero. */
export function summarizeDay(signal: SignalDefinition, records: readonly SignalRecord[], day: Date): string {
  const key = dayKey(day);
  const found = records
    .filter(r => r.signalId === signal.id && dayKey(new Date(r.at)) === key)
    .toSorted((a, b) => a.at.localeCompare(b.at));

  if (found.length === 0) {
    return NOT_RECORDED;
  }
  if (signal.type === 'event') {
    return found.length === 1 ? 'Sim' : `Sim (${found.length}x)`;
  }
  if (signal.type === 'inspection') {
    const options = found.map(r => r.option ?? '');

    return options.filter((o, i) => o !== options[i - 1]).join(' → ');
  }
  const values = found.map(r => r.value ?? 0);

  if (signal.type === 'measure') {
    const min = Math.min(...values);
    const max = Math.max(...values);

    return min === max ? formatted(min) : `${formatted(min)}–${formatted(max)}`;
  }

  return formatted(values.reduce((sum, v) => sum + v, 0));
}

export interface SignalRow {
  readonly signal: SignalDefinition;
  readonly cells: readonly string[];
}

/** Linhas da tabela: os sinais principais sempre; os demais só se houver lançamento nos três dias. */
export function signalRows(
  signals: readonly SignalDefinition[],
  records: readonly SignalRecord[],
  days: readonly Date[],
): readonly SignalRow[] {
  return signals
    .map(signal => ({ cells: days.map(d => summarizeDay(signal, records, d)), signal }))
    .filter(row => row.signal.core === true || row.cells.some(c => c !== NOT_RECORDED));
}

/** Os lançamentos do Registro diário no formato dos sinais (só os parâmetros que a tabela conhece). */
export function fromDailyEntries(entries: readonly ParameterEntry[]): readonly SignalRecord[] {
  return entries
    .filter(e => SIGNALS.some(s => s.daily === true && s.id === e.parameterId))
    .map(e => ({ at: e.at, author: e.author, id: e.id, signalId: e.parameterId, value: e.value }));
}

export interface ExamRow {
  readonly name: string;
  readonly unit: string;
  readonly latest: number;
  readonly previous: number | null;
  /** ISO 8601 do último resultado. */
  readonly at: string;
}

/** Último resultado de cada exame até o dia escolhido, com o anterior; os mais recentes primeiro. */
export function examRows(entries: readonly ParameterEntry[], day: Date): readonly ExamRow[] {
  const limit = dayKey(day);
  const byExam = new Map<string, ParameterEntry[]>();

  for (const entry of entries.toSorted((a, b) => a.at.localeCompare(b.at))) {
    if (entry.parameterLabel !== undefined && dayKey(new Date(entry.at)) <= limit) {
      byExam.set(entry.parameterId, [...(byExam.get(entry.parameterId) ?? []), entry]);
    }
  }

  return [...byExam.values()]
    .map(list => {
      const last = list[list.length - 1];

      return {
        at: last.at,
        latest: last.value,
        name: last.parameterLabel as string,
        previous: list.length > 1 ? list[list.length - 2].value : null,
        unit: last.unit ?? '',
      };
    })
    .toSorted((a, b) => b.at.localeCompare(a.at));
}

export type DeviceKind = 'SNE' | 'GTT';

export interface Device {
  readonly id: string;
  readonly kind: DeviceKind;
  /** Locais inspecionados (narinas ou estoma). */
  readonly sites: readonly string[];
  /** ISO 8601: base para o dispositivo-dia dos indicadores. */
  readonly insertedAt: string;
}

export const SKIN_FIELDS = [
  { id: 'hyperemia', label: 'Hiperemia', options: ['Ausente', 'Discreta', 'Moderada', 'Intensa'] },
  { id: 'lesion', label: 'Lesão', options: ['Ausente', 'Erosão', 'Escoriação', 'Úlcera'] },
  { id: 'secretion', label: 'Secreção', options: ['Ausente', 'Serosa', 'Purulenta', 'Sanguinolenta'] },
  { id: 'leak', label: 'Vazamento', options: ['Não', 'Sim', 'Não se aplica'] },
  { id: 'pain', label: 'Dor', options: ['Ausente', 'Leve', 'Moderada', 'Intensa'] },
] as const;

export const DEVICE_FIELDS = [
  { id: 'fixation', label: 'Fixação' },
  { id: 'position', label: 'Posicionamento' },
  { id: 'integrity', label: 'Integridade do dispositivo' },
  { id: 'function', label: 'Funcionamento' },
] as const;

export const DEVICE_OPTIONS = ['Adequado', 'Alterado'] as const;

/** Descrição de cada grau (0 a 4) por dispositivo. O grau é escolhido pelo profissional, nunca calculado. */
export const GRADES: Readonly<Record<DeviceKind, readonly string[]>> = {
  GTT: [
    '0 · Normal: pele íntegra, sem alterações',
    '1 · Leve: hiperemia discreta, sem lesão',
    '2 · Moderada: dermatite, erosão ou granuloma',
    '3 · Importante: lesão extensa, secreção purulenta ou extravasamento significativo',
    '4 · Grave: suspeita de deslocamento, peritonite ou complicação importante',
  ],
  SNE: [
    '0 · Normal: pele íntegra, sem alterações',
    '1 · Leve: hiperemia, sem lesão',
    '2 · Moderada: erosão ou escoriação superficial',
    '3 · Importante: perda de integridade cutânea, ulceração ou sangramento',
    '4 · Grave: lesão extensa ou sinais de complicação local',
  ],
};

export interface DeviceAssessment {
  readonly id: string;
  readonly deviceId: string;
  readonly site: string;
  /** ISO 8601 */
  readonly at: string;
  readonly author: string;
  readonly grade: number;
  /** Campos de pele e do dispositivo por id; pele íntegra não tem campos de pele. */
  readonly findings: Readonly<Record<string, string>>;
  readonly note?: string;
}

export type NewDeviceAssessment = Omit<DeviceAssessment, 'id'>;

export interface SiteSummary {
  readonly site: string;
  /** Grau por dia (o último do dia) ou "—". */
  readonly grades: readonly string[];
  readonly trend: '' | 'Piorando' | 'Melhorando' | 'Estável';
}

function trendOf(known: readonly number[]): SiteSummary['trend'] {
  if (known.length < 2) {
    return '';
  }
  const delta = known[known.length - 1] - known[0];

  if (delta === 0) {
    return 'Estável';
  }

  return delta > 0 ? 'Piorando' : 'Melhorando';
}

export function siteSummaries(
  device: Device,
  assessments: readonly DeviceAssessment[],
  days: readonly Date[],
): readonly SiteSummary[] {
  return device.sites.map(site => {
    const values = days.map(day => {
      const key = dayKey(day);

      return assessments
        .filter(a => a.deviceId === device.id && a.site === site && dayKey(new Date(a.at)) === key)
        .toSorted((a, b) => a.at.localeCompare(b.at))
        .at(-1)?.grade;
    });

    return {
      grades: values.map(v => (v === undefined ? NOT_RECORDED : String(v))),
      site,
      trend: trendOf(values.filter(v => v !== undefined)),
    };
  });
}
