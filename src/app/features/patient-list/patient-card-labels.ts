import { type AttentionLevel, type PatientSituation } from '../../shared/clinical-rules/clinical-rules';
import { Adequacy } from './patient-list.models';

/**
 * Início da terapia nutricional em texto: tempo decorrido até a data selecionada (FR-003). Sem início informado, texto
 * vazio: a tela não mostra o que não existe (Thiago, 2026-12-07).
 */
export function therapyStartLabel(days: number | null): string {
  if (days === null) {
    return '';
  }
  if (days === 0) {
    return 'TN iniciada hoje';
  }
  if (days < 30) {
    return `TN há ${days} ${days === 1 ? 'dia' : 'dias'}`;
  }
  const months = Math.floor(days / 30);

  return `TN há ${months} ${months === 1 ? 'mês' : 'meses'}`;
}

/** Texto da adequação (cor nunca é o único sinal): indisponível nunca vira 0%. */
export function adequacyLabel(adequacy: Adequacy | null): string {
  if (adequacy === null || (adequacy.caloric === null && adequacy.protein === null)) {
    return 'Adequação indisponível';
  }
  const part = (name: string, v: number | null): string => (v === null ? `${name} indisponível` : `${name} ${v}%`);

  return `${part('Calórica', adequacy.caloric)} · ${part('Proteica', adequacy.protein)}`;
}

/** Há ao menos um valor para o gauge. */
export function hasAdequacy(adequacy: Adequacy | null): adequacy is Adequacy {
  return adequacy !== null && (adequacy.caloric !== null || adequacy.protein !== null);
}

/**
 * Média do dia das adequações já presentes na lista (FR-006): só agrega os valores recebidos,
 * sem recalcular a adequação individual. `null` quando ninguém tem o valor.
 */
export function dailyAdequacy(list: readonly { readonly adequacy: Adequacy | null }[]): Adequacy | null {
  const mean = (values: readonly number[]): number | null =>
    values.length === 0 ? null : Math.round(values.reduce((a, b) => a + b, 0) / values.length);
  const pick = (key: keyof Adequacy): number[] =>
    list.flatMap(p => (p.adequacy?.[key] === null || p.adequacy === null ? [] : [p.adequacy[key] as number]));
  const result = { caloric: mean(pick('caloric')), protein: mean(pick('protein')) };

  return hasAdequacy(result) ? result : null;
}

/** Meta em % com texto de situação (a cor nunca é o único sinal): crítico <20, alerta <50, na meta. Sem valor, vazio. */
export function goalLabel(value: number | null): string {
  if (value === null) {
    return '';
  }
  let status = 'na meta';

  if (value < 20) {
    status = 'crítico';
  } else if (value < 50) {
    status = 'alerta';
  }

  return `${value}% · ${status}`;
}

/** Data de nascimento em texto (dd/mm/aaaa). */
export function birthLabel(isoDate: string): string {
  const [year, month, day] = isoDate.split('-');

  return `${day}/${month}/${year}`;
}

/** Tag de status da linha da tabela (fora a terapia): Finalizado e Primeira avaliação. Linha normal não tem tag. */
export interface StatusTag {
  readonly label: string;
  readonly tone: 'active' | 'neutral';
}

export const SITUATION_LABELS: Readonly<Record<PatientSituation, string>> = {
  adjusting: 'Em ajuste',
  'awaiting-start': 'Aguardando início',
  'on-target': 'Em meta',
};

export const ATTENTION_LABELS: Readonly<Record<AttentionLevel, string>> = {
  attention: 'Merece atenção',
  mandatory: 'Ação necessária',
  none: '',
};

/** Lançamento no sistema do hospital: a lançar (algo novo para copiar) ou já lançado. */
export type LaunchTagState = 'launched' | 'to-launch';

/**
 * Tags da coluna Status. A situação (aguardando início, em ajuste, em meta) não é tag (Thiago, 2026-12-18): fica nos
 * números da Home. Aparecem só as exceções: atenção D4/D7, a lançar, lançado, finalizado e primeira avaliação.
 */
export function statusTags(patient: {
  readonly attention?: AttentionLevel;
  readonly finished: boolean;
  readonly firstEvaluation: boolean;
  readonly launch?: LaunchTagState | null;
}): readonly StatusTag[] {
  return [
    ...(patient.attention === undefined || patient.attention === 'none'
      ? []
      : [{ label: ATTENTION_LABELS[patient.attention], tone: 'active' as const }]),
    ...(patient.launch === 'to-launch' ? [{ label: 'A lançar', tone: 'active' as const }] : []),
    ...(patient.launch === 'launched' ? [{ label: 'Lançado', tone: 'neutral' as const }] : []),
    ...(patient.finished ? [{ label: 'Finalizado', tone: 'neutral' as const }] : []),
    ...(patient.firstEvaluation ? [{ label: 'Primeira avaliação', tone: 'active' as const }] : []),
  ];
}

/** Ala e leito em texto; sem nenhum dos dois, "Não informado" (regra de células vazias da tabela, 2026-12-07). */
export function locationLabel(patient: { readonly ward: string; readonly bed: string }): string {
  const parts = [patient.ward, patient.bed === '' ? '' : `Leito ${patient.bed}`].filter(part => part !== '');

  return parts.length === 0 ? 'Não informado' : parts.join(' · ');
}
