import { NUTRITION_ROUTES, NutritionRoute } from '../plan/plan.models';
import { formatNumber } from '../plan/plan-targets';

export type AdministrationModality = 'continuous' | 'intermittent' | 'cyclic';

export const MODALITY_OPTIONS: readonly { readonly id: AdministrationModality; readonly label: string }[] = [
  { id: 'continuous', label: 'Contínua' },
  { id: 'intermittent', label: 'Intermitente' },
  { id: 'cyclic', label: 'Cíclica' },
];

/** Vias que o editor prescreve (Thiago/Wanderson, 2026-12-05): enteral e parenteral. */
export type InfusionRoute = 'NE' | 'NP';

/** Horas de infusão por dia na modalidade contínua: 22 h na enteral e 24 h na parenteral (e demais vias). */
export function continuousHours(route: NutritionRoute): number {
  return route === 'NE' ? 22 : 24;
}

/** Fórmula escolhida do catálogo da Farmácia (somente leitura aqui, FR-015). */
export interface PrescriptionFormula {
  readonly id: string;
  readonly name: string;
  readonly kcalPerMl: number | null;
  readonly proteinPerMl: number | null;
}

/** Entrada do formulário de ajuste; números como texto digitado (vírgula ou ponto) e horários em `HH:MM`. */
export interface PrescriptionDraft {
  readonly route: NutritionRoute;
  readonly formula: PrescriptionFormula | null;
  readonly modality: AdministrationModality;
  /** Início da infusão, do período (cíclica) ou da 1ª etapa (intermitente). */
  readonly startTime: string;
  /** Contínua e cíclica: vazão em mL/h. */
  readonly rate: string;
  /** Cíclica: fim do período (pode atravessar a meia-noite). */
  readonly endTime: string;
  /** Intermitente. */
  readonly stageVolume: string;
  readonly stageCount: string;
  readonly stageMinutes: string;
  /** Horas do início de uma etapa ao início da seguinte. */
  readonly intervalHours: string;
  readonly nursingNotes: string;
}

/** Via em que o editor abre. */
export const DEFAULT_PRESCRIPTION_ROUTE: InfusionRoute = 'NE';

/** Formulário em branco: a modalidade vem pré-selecionada como Contínua e o prescritor pode trocar. */
export const EMPTY_DRAFT: PrescriptionDraft = {
  endTime: '',
  formula: null,
  intervalHours: '',
  modality: 'continuous',
  nursingNotes: '',
  rate: '',
  route: DEFAULT_PRESCRIPTION_ROUTE,
  stageCount: '',
  stageMinutes: '',
  stageVolume: '',
  startTime: '',
};

/** Uma prescrição por via ativa; o conjunto delas é a prescrição vigente do paciente (FR-019). */
export interface Prescription {
  readonly route: NutritionRoute;
  readonly formulaId: string;
  readonly formulaName: string;
  readonly kcalPerMl: number;
  readonly proteinPerMl: number;
  /** Volume prescrito por dia, calculado pela modalidade. */
  readonly volumeMl: number;
  readonly modality: AdministrationModality;
  readonly startTime: string;
  /** Só em prescrições gravadas antes dos campos por modalidade; as novas vêm vazias. */
  readonly pauseTimes: readonly string[];
  readonly endTime?: string | null;
  readonly rateMlPerHour?: number | null;
  readonly stageVolumeMl?: number | null;
  readonly stageCount?: number | null;
  readonly stageMinutes?: number | null;
  readonly intervalHours?: number | null;
  readonly nursingNotes: string;
  /** ISO 8601 */
  readonly at: string;
  readonly author: string;
}

/** Substitui a prescrição vigente inteira: uma entrada por via ativa. */
export interface PrescriptionSaveRequest {
  readonly patientId: string;
  readonly prescriptions: readonly Prescription[];
}

/** Metas vigentes usadas na comparação; `null` = sem meta definida. */
export interface IntakeTargets {
  readonly kcalPerDay: number;
  readonly proteinPerDay: number;
}

export interface PrescriptionIntake {
  readonly kcal: number;
  readonly protein: number;
  /** Volume diário calculado. */
  readonly volumeMl: number;
  /** Horas de infusão por dia (na intermitente, a soma das etapas). */
  readonly hours: number;
  /** Vazão durante a infusão. */
  readonly rateMlPerHour: number;
  /** Percentuais frente à meta; `null` quando não há meta. */
  readonly kcalPercent: number | null;
  readonly proteinPercent: number | null;
}

/** Aporte somado das vias ativas frente à meta (FR-005/FR-019). */
export interface TotalIntake {
  readonly kcal: number;
  readonly protein: number;
  readonly kcalPercent: number | null;
  readonly proteinPercent: number | null;
}

export interface PrescriptionEvaluation {
  /** `null` quando faltam dados para um aporte confiável (nunca um valor enganoso). */
  readonly intake: PrescriptionIntake | null;
  readonly errors: PrescriptionErrors;
  /** Pode ser salva: sem nenhum erro. */
  readonly valid: boolean;
}

export interface PrescriptionErrors {
  readonly formula?: string;
  readonly rate?: string;
  readonly startTime?: string;
  readonly endTime?: string;
  readonly stageVolume?: string;
  readonly stageCount?: string;
  readonly stageMinutes?: string;
  readonly intervalHours?: string;
}

export const FORMULA_REQUIRED_HINT = 'Escolha uma fórmula do catálogo.';
export const FORMULA_NO_DENSITY_HINT = 'A fórmula escolhida não tem densidade calórica e proteica cadastrada.';
export const RATE_INVALID_HINT = 'Informe uma vazão entre 0 e 2.000 mL/h.';
export const START_REQUIRED_HINT = 'Informe o horário previsto de início.';
export const END_REQUIRED_HINT = 'Informe o horário de fim do período.';
export const END_SAME_AS_START_HINT = 'O fim deve ser diferente do início.';
export const STAGE_VOLUME_INVALID_HINT = 'Informe um volume por etapa entre 0 e 5.000 mL.';
export const STAGE_COUNT_INVALID_HINT = 'Informe de 1 a 24 etapas por dia.';
export const STAGE_MINUTES_INVALID_HINT = 'Informe a duração da etapa em minutos (1 a 1.440).';
export const INTERVAL_REQUIRED_HINT = 'Informe o intervalo em horas entre o início das etapas.';
export const INTERVAL_TOO_SHORT_HINT = 'O intervalo deve ser maior que a duração da etapa.';
export const STAGES_OVER_DAY_HINT = 'As etapas não cabem em 24 h.';
export const DAILY_VOLUME_TOO_HIGH_HINT = 'O volume diário passa de 20.000 mL.';

const MINUTES_PER_DAY = 24 * 60;
const MAX_DAILY_VOLUME = 20_000;
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/u;

/** Minutos desde 00:00; `null` quando o texto não é um horário `HH:MM` válido. */
export function minutesOf(time: string): number | null {
  const match = TIME.exec(time.trim());

  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

/** Número maior que zero e até `max`; `null` para qualquer outra coisa. */
function parsePositive(text: string, max: number): number | null {
  const normalized = text.trim().replace(',', '.');
  const value = /^\d+(\.\d+)?$/u.test(normalized) ? Number(normalized) : Number.NaN;

  return value > 0 && value <= max ? value : null;
}

function parseCount(text: string, max: number): number | null {
  const value = parsePositive(text, max);

  return value !== null && Number.isInteger(value) ? value : null;
}

const round = (value: number, digits: number): number => Math.round(value * 10 ** digits) / 10 ** digits;

const hasDensity = (value: number | null): value is number => value !== null && value > 0;

/** Minutos de um período `HH:MM`–`HH:MM`, atravessando a meia-noite quando o fim é antes do início. */
const periodMinutes = (start: number, end: number): number => (end - start + MINUTES_PER_DAY) % MINUTES_PER_DAY;

/** Parâmetros de infusão válidos da modalidade e o volume diário que resulta deles. */
interface Infusion {
  readonly volumeMl: number;
  readonly hours: number;
  readonly rateMlPerHour: number;
  readonly params: Pick<
    Prescription,
    'endTime' | 'intervalHours' | 'rateMlPerHour' | 'stageCount' | 'stageMinutes' | 'stageVolumeMl'
  >;
}

const NO_PARAMS: Infusion['params'] = {
  endTime: null,
  intervalHours: null,
  rateMlPerHour: null,
  stageCount: null,
  stageMinutes: null,
  stageVolumeMl: null,
};

interface InfusionResult {
  readonly infusion: Infusion | null;
  readonly errors: PrescriptionErrors;
}

/** Contínua e cíclica: volume diário = vazão × horas de infusão. */
function byRate(draft: PrescriptionDraft): InfusionResult {
  const rate = parsePositive(draft.rate, 2000);
  const start = minutesOf(draft.startTime);
  let errors: PrescriptionErrors = rate === null ? { rate: RATE_INVALID_HINT } : {};
  let minutes: number | null = continuousHours(draft.route) * 60;
  let endTime: string | null = null;

  if (draft.modality === 'cyclic') {
    const end = minutesOf(draft.endTime);

    minutes = null;
    if (end === null) {
      errors = { ...errors, endTime: END_REQUIRED_HINT };
    } else if (end === start) {
      errors = { ...errors, endTime: END_SAME_AS_START_HINT };
    } else if (start !== null) {
      minutes = periodMinutes(start, end);
      endTime = draft.endTime;
    }
  }
  if (rate === null || minutes === null) {
    return { errors, infusion: null };
  }

  return {
    errors,
    infusion: {
      hours: round(minutes / 60, 2),
      params: { ...NO_PARAMS, endTime, rateMlPerHour: rate },
      rateMlPerHour: rate,
      volumeMl: round((rate * minutes) / 60, 1),
    },
  };
}

/** Intermitente: volume diário = volume por etapa × número de etapas. */
function byStages(draft: PrescriptionDraft): InfusionResult {
  const volume = parsePositive(draft.stageVolume, 5000);
  const count = parseCount(draft.stageCount, 24);
  const minutes = parseCount(draft.stageMinutes, MINUTES_PER_DAY);
  // Com uma única etapa não há intervalo.
  const interval = count === 1 ? null : parsePositive(draft.intervalHours, 24);
  let errors: PrescriptionErrors = {
    ...(volume === null ? { stageVolume: STAGE_VOLUME_INVALID_HINT } : {}),
    ...(count === null ? { stageCount: STAGE_COUNT_INVALID_HINT } : {}),
    ...(minutes === null ? { stageMinutes: STAGE_MINUTES_INVALID_HINT } : {}),
    ...(count !== 1 && interval === null ? { intervalHours: INTERVAL_REQUIRED_HINT } : {}),
  };

  if (count !== null && minutes !== null && interval !== null) {
    if (interval * 60 <= minutes) {
      errors = { ...errors, intervalHours: INTERVAL_TOO_SHORT_HINT };
    } else if (interval * 60 * (count - 1) + minutes > MINUTES_PER_DAY) {
      errors = { ...errors, intervalHours: STAGES_OVER_DAY_HINT };
    }
  }
  if (volume === null || count === null || minutes === null || Object.keys(errors).length > 0) {
    return { errors, infusion: null };
  }

  return {
    errors,
    infusion: {
      hours: round((count * minutes) / 60, 2),
      params: {
        ...NO_PARAMS,
        intervalHours: interval,
        stageCount: count,
        stageMinutes: minutes,
        stageVolumeMl: volume,
      },
      rateMlPerHour: round((volume * 60) / minutes, 1),
      volumeMl: round(volume * count, 1),
    },
  };
}

function infusionOf(draft: PrescriptionDraft): InfusionResult {
  const result = draft.modality === 'intermittent' ? byStages(draft) : byRate(draft);
  let { errors, infusion } = result;

  if (minutesOf(draft.startTime) === null) {
    errors = { ...errors, startTime: START_REQUIRED_HINT };
  }
  if (infusion !== null && infusion.volumeMl > MAX_DAILY_VOLUME) {
    const field = draft.modality === 'intermittent' ? 'stageVolume' : 'rate';

    errors = { ...errors, [field]: DAILY_VOLUME_TOO_HIGH_HINT };
    infusion = null;
  }

  return { errors, infusion };
}

/**
 * Calcula o volume diário pela modalidade e o aporte (volume × densidade por mL), comparando com a meta vigente
 * quando existe (FR-005..FR-007). Regra em `docs/regras-de-negocio/prescricao-nutricional.md`.
 */
export function evaluatePrescription(draft: PrescriptionDraft, targets: IntakeTargets | null): PrescriptionEvaluation {
  const { errors: infusionErrors, infusion } = infusionOf(draft);
  const formula = draft.formula;
  let errors: PrescriptionErrors = infusionErrors;

  if (formula === null) {
    errors = { ...errors, formula: FORMULA_REQUIRED_HINT };
  } else if (!hasDensity(formula.kcalPerMl) || !hasDensity(formula.proteinPerMl)) {
    errors = { ...errors, formula: FORMULA_NO_DENSITY_HINT };
  }
  const valid = Object.keys(errors).length === 0;

  if (formula === null || errors.formula || infusion === null) {
    return { errors, intake: null, valid };
  }
  const kcal = round(infusion.volumeMl * (formula.kcalPerMl as number), 1);
  const protein = round(infusion.volumeMl * (formula.proteinPerMl as number), 1);

  return {
    errors,
    intake: {
      hours: infusion.hours,
      kcal,
      kcalPercent: targets ? Math.round((kcal / targets.kcalPerDay) * 100) : null,
      protein,
      proteinPercent: targets ? Math.round((protein / targets.proteinPerDay) * 100) : null,
      rateMlPerHour: round(infusion.rateMlPerHour, 1),
      volumeMl: infusion.volumeMl,
    },
    valid,
  };
}

/** Soma o aporte de cada via ativa; `null` se alguma via ainda não tem aporte confiável (nunca um total parcial). */
export function totalIntake(
  intakes: readonly (PrescriptionIntake | null)[],
  targets: IntakeTargets | null,
): TotalIntake | null {
  const known = intakes.filter((i): i is PrescriptionIntake => i !== null);

  if (known.length === 0 || known.length !== intakes.length) {
    return null;
  }
  const kcal = round(
    known.reduce((sum, i) => sum + i.kcal, 0),
    1,
  );
  const protein = round(
    known.reduce((sum, i) => sum + i.protein, 0),
    1,
  );

  return {
    kcal,
    kcalPercent: targets ? Math.round((kcal / targets.kcalPerDay) * 100) : null,
    protein,
    proteinPercent: targets ? Math.round((protein / targets.proteinPerDay) * 100) : null,
  };
}

/** Rótulo da via no formulário e no resumo: "NE · Nutrição enteral". */
export function routeTitle(route: NutritionRoute): string {
  return `${route} · ${NUTRITION_ROUTES.find(r => r.id === route)?.label ?? ''}`;
}

/** Monta a prescrição a gravar; `null` se o rascunho não é salvável. */
export function toPrescription(
  draft: PrescriptionDraft,
  context: { readonly at: string; readonly author: string },
): Prescription | null {
  const { infusion } = infusionOf(draft);
  const formula = draft.formula;

  if (!evaluatePrescription(draft, null).valid || formula === null || infusion === null) {
    return null;
  }

  return {
    ...infusion.params,
    at: context.at,
    author: context.author,
    formulaId: formula.id,
    formulaName: formula.name,
    kcalPerMl: formula.kcalPerMl as number,
    modality: draft.modality,
    nursingNotes: draft.nursingNotes.trim(),
    pauseTimes: [],
    proteinPerMl: formula.proteinPerMl as number,
    route: draft.route,
    startTime: draft.startTime,
    volumeMl: infusion.volumeMl,
  };
}

/** Gravada antes dos campos por modalidade: não tem vazão nem etapas. */
export function isLegacyPrescription(prescription: Prescription): boolean {
  return (prescription.rateMlPerHour ?? null) === null && (prescription.stageCount ?? null) === null;
}

export function modalityLabel(modality: AdministrationModality): string {
  return MODALITY_OPTIONS.find(o => o.id === modality)?.label ?? '';
}

/** Horários e parâmetros da infusão em uma linha, conforme a modalidade. */
export function scheduleText(prescription: Prescription): string {
  const { endTime, intervalHours, modality, rateMlPerHour, stageCount, stageMinutes, stageVolumeMl } = prescription;
  const start = `Início ${prescription.startTime}`;
  const amount = (value: number): string => formatNumber(value, 0, 1);

  if (isLegacyPrescription(prescription)) {
    return prescription.pauseTimes.length === 0 ? start : `${start} · pausa ${prescription.pauseTimes.join(', ')}`;
  }
  if (modality === 'intermittent') {
    const stages = `${stageCount} ${stageCount === 1 ? 'etapa' : 'etapas'} de ${amount(stageVolumeMl ?? 0)} mL`;
    const interval = intervalHours ? ` a cada ${amount(intervalHours)} h` : '';

    return `${stages} (${stageMinutes} min)${interval} · 1ª às ${prescription.startTime}`;
  }
  const flow = `${amount(rateMlPerHour ?? 0)} mL/h`;

  return modality === 'cyclic'
    ? `Das ${prescription.startTime} às ${endTime} · ${flow}`
    : `${start} · ${flow} por ${continuousHours(prescription.route)} h`;
}

/** Horas de infusão por dia de uma prescrição gravada; `null` quando não há como saber. */
function infusionHours(prescription: Prescription): number | null {
  // As anteriores à regra das 22 h eram contínuas de 24 h; nas demais modalidades não há como saber.
  if (isLegacyPrescription(prescription)) {
    return prescription.modality === 'continuous' ? 24 : null;
  }
  if (prescription.modality === 'continuous') {
    return continuousHours(prescription.route);
  }
  if (prescription.modality === 'intermittent') {
    return round(((prescription.stageCount ?? 0) * (prescription.stageMinutes ?? 0)) / 60, 2);
  }
  const start = minutesOf(prescription.startTime);
  const end = minutesOf(prescription.endTime ?? '');

  return start === null || end === null ? null : round(periodMinutes(start, end) / 60, 2);
}

/** Prescrição ativa do paciente (FT-004-8). Somente leitura nesta story: manter não altera nenhum campo. */
export interface ActivePrescription {
  /** ISO de quando foi prescrita. */
  readonly at: string;
  readonly author: string;
  /** Nome da fórmula do catálogo da Farmácia. */
  readonly formula: string;
  /** Horas de administração por dia; `null` quando não informado. */
  readonly hoursPerDay: number | null;
  readonly kcal: number;
  /** Vazão em ml/h; `null` quando não se aplica. */
  readonly flowMlPerHour: number | null;
  readonly proteinG: number;
  /** Módulo proteico em g; `null` quando não há. */
  readonly proteinModuleG: number | null;
  readonly role: string;
  readonly route: NutritionRoute;
  readonly volumeMlPerDay: number;
}

/** Registro de que a revisão diária ocorreu (decisão "manter"). */
export interface PrescriptionReview {
  readonly at: string;
  readonly author: string;
  /** Dia da revisão (AAAA-MM-DD). */
  readonly day: string;
}

export interface PrescriptionReviewRequest extends PrescriptionReview {
  readonly patientId: string;
}

/** Texto de um número opcional com unidade; "—" quando ausente. */
export function formatOptional(value: number | null, unit: string, digits = 0): string {
  return value === null ? '—' : `${formatNumber(value, 0, digits)} ${unit}`;
}

/** Papel exibido na projeção da prescrição para o resumo da revisão (só o médico prescreve). */
export const PRESCRIBER_ROLE = 'Médico';

/** Projeção somente leitura da prescrição vigente para o resumo da revisão diária (FT-004-8). */
export function toActivePrescription(prescription: Prescription): ActivePrescription {
  const hours = infusionHours(prescription);
  // Na intermitente não há uma vazão do dia; nas contínuas antigas ela sai do volume.
  const flow =
    prescription.rateMlPerHour ??
    (prescription.modality === 'continuous' && hours !== null ? Math.round(prescription.volumeMl / hours) : null);

  return {
    at: prescription.at,
    author: prescription.author,
    flowMlPerHour: flow,
    formula: prescription.formulaName,
    hoursPerDay: hours,
    kcal: Math.round(prescription.kcalPerMl * prescription.volumeMl),
    proteinG: Math.round(prescription.proteinPerMl * prescription.volumeMl * 10) / 10,
    proteinModuleG: null,
    role: PRESCRIBER_ROLE,
    route: prescription.route,
    volumeMlPerDay: prescription.volumeMl,
  };
}
