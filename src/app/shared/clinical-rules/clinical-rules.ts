/**
 * Regras clínicas da jornada do médico (docs/regras-de-negocio/jornada-clinica-respostas-17-12.md), como funções puras:
 * situação do paciente, dias de terapia, atenção em D4 e ação obrigatória em D7, alto débito, recebido baixo, IMC baixo
 * (GLIM) e peso ideal/ajustado. Os cortes são parâmetros do gestor; os padrões abaixo valem até o backend entregá-los.
 */

export interface ClinicalParams {
  /** Percentual da meta a partir do qual o paciente está "em meta". */
  readonly targetCutoffPct: number;
  /** Dia de terapia em que a meta baixa "merece atenção". */
  readonly attentionDay: number;
  /** Dia de terapia em que a meta baixa exige ação (notifica o médico sem bloquear a prescrição). */
  readonly mandatoryDay: number;
  /** Recebido/previsto abaixo disso é destacado (NE e NP). */
  readonly lowReceivedPct: number;
  readonly highOstomyMl24h: number;
  readonly highSngMl24h: number;
  /** Líquidas em 24 h a partir das quais há diarreia. */
  readonly diarrheaLiquid: number;
  /** IMC de referência do peso ideal. */
  readonly referenceBmi: number;
  /** Fator do peso ajustado (0,25 ou 0,33, a confirmar com a equipe). */
  readonly adjustedFactor: number;
  /** 1 = conduta "manter" não precisa ser lançada de novo no sistema do hospital (parâmetro do gestor). */
  readonly keptNoLaunch: number;
}

export const DEFAULT_CLINICAL_PARAMS: ClinicalParams = {
  adjustedFactor: 0.25,
  keptNoLaunch: 0,
  attentionDay: 4,
  diarrheaLiquid: 3,
  highOstomyMl24h: 1500,
  highSngMl24h: 1000,
  lowReceivedPct: 80,
  mandatoryDay: 7,
  referenceBmi: 25,
  targetCutoffPct: 90,
};

export type PatientSituation = 'awaiting-start' | 'adjusting' | 'on-target';

export interface SituationInput {
  /** Há prescrição ativa. */
  readonly prescribed: boolean;
  /** A terapia foi iniciada (sem registro de "não iniciou"). */
  readonly started: boolean;
  /** Percentual da meta calórica e proteica recebido; `null` = sem meta ou sem registro. */
  readonly caloriePct: number | null;
  readonly proteinPct: number | null;
}

/**
 * Aguardando início (sem prescrição ou "não iniciou"), Em ajuste (abaixo do corte em calorias ou proteínas) e Em meta
 * (corte ou mais nas duas). Acima de 110% segue "em meta": só informação. Desmame não é situação.
 */
export function patientSituation(
  input: SituationInput,
  params: ClinicalParams = DEFAULT_CLINICAL_PARAMS,
): PatientSituation {
  if (!input.prescribed || !input.started) {
    return 'awaiting-start';
  }
  const below = [input.caloriePct, input.proteinPct].some(pct => pct !== null && pct < params.targetCutoffPct);
  const unknown = input.caloriePct === null && input.proteinPct === null;

  return below || unknown ? 'adjusting' : 'on-target';
}

const DAY_MS = 86_400_000;

/** Dia de terapia: o dia do início é o D1. Antes do início, ou sem início, não há dia. */
export function therapyDay(startIso: string | null, todayIso: string): number | null {
  if (startIso === null) {
    return null;
  }
  const days = Math.round((Date.parse(todayIso) - Date.parse(startIso)) / DAY_MS);

  return days < 0 ? null : days + 1;
}

export type AttentionLevel = 'none' | 'attention' | 'mandatory';

/**
 * D1 a D3 abaixo da meta: sem alerta. D4 em diante: "merece atenção". D7 em diante: ação obrigatória. Só vale com a meta
 * abaixo do corte e fora de desmame.
 */
export function attentionLevel(
  day: number | null,
  situation: PatientSituation,
  weaning: boolean,
  params: ClinicalParams = DEFAULT_CLINICAL_PARAMS,
): AttentionLevel {
  if (day === null || situation !== 'adjusting' || weaning) {
    return 'none';
  }
  if (day >= params.mandatoryDay) {
    return 'mandatory';
  }

  return day >= params.attentionDay ? 'attention' : 'none';
}

export function isDiarrhea(liquidStools: number, params: ClinicalParams = DEFAULT_CLINICAL_PARAMS): boolean {
  return liquidStools >= params.diarrheaLiquid;
}

export type OutputKind = 'ostomy' | 'sng';

/** Alto débito: ostomia acima de 1.500 mL/24 h; SNG acima de 1.000 mL/24 h (esse também notifica). */
export function highOutput(
  kind: OutputKind,
  ml24h: number,
  params: ClinicalParams = DEFAULT_CLINICAL_PARAMS,
): { readonly high: boolean; readonly notify: boolean } {
  const limit = kind === 'ostomy' ? params.highOstomyMl24h : params.highSngMl24h;
  const high = ml24h > limit;

  return { high, notify: high && kind === 'sng' };
}

/** Recebido abaixo do corte (80%): só NE e NP destacam; oral não. */
export function lowReceived(
  route: 'NE' | 'NP' | 'ORAL',
  receivedPct: number,
  params: ClinicalParams = DEFAULT_CLINICAL_PARAMS,
): boolean {
  return route !== 'ORAL' && receivedPct < params.lowReceivedPct;
}

/** IMC "baixo" (critério GLIM): menos de 20 abaixo de 70 anos; menos de 22 aos 70 ou mais. */
export function isLowBmi(bmi: number, ageYears: number): boolean {
  return bmi < (ageYears >= 70 ? 22 : 20);
}

/** Peso ideal = IMC de referência × altura² (altura em cm). */
export function idealWeightKg(heightCm: number, params: ClinicalParams = DEFAULT_CLINICAL_PARAMS): number {
  const meters = heightCm / 100;

  return params.referenceBmi * meters * meters;
}

/** Peso ajustado = ideal + fator × (real − ideal). */
export function adjustedWeightKg(
  realKg: number,
  heightCm: number,
  params: ClinicalParams = DEFAULT_CLINICAL_PARAMS,
): number {
  const ideal = idealWeightKg(heightCm, params);

  return ideal + params.adjustedFactor * (realKg - ideal);
}
