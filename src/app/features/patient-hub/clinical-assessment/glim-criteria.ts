/**
 * Critérios do GLIM no card da Avaliação clínica (Thiago, 2026-12-07): a conversa pergunta um critério por vez e o
 * resultado é consolidado. As respostas viajam no campo `unit` do item (máx. 30 caracteres), como "1,0,1,1,0", sem
 * mudar o contrato da API; o valor do item segue 0 (sem desnutrição), 1 (moderada) ou 2 (grave).
 */
export type GlimCriterionId = 'inflammation' | 'intake' | 'lowBmi' | 'muscle' | 'weightLoss';
export type GlimGroup = 'etiologic' | 'phenotypic';

export interface GlimCriterion {
  readonly id: GlimCriterionId;
  readonly group: GlimGroup;
  readonly label: string;
  readonly question: string;
}

export const GLIM_CRITERIA: readonly GlimCriterion[] = [
  {
    group: 'phenotypic',
    id: 'weightLoss',
    label: 'Perda de peso',
    question: 'O paciente teve perda de peso não intencional?',
  },
  { group: 'phenotypic', id: 'lowBmi', label: 'IMC baixo', question: 'O paciente está com IMC baixo?' },
  {
    group: 'phenotypic',
    id: 'muscle',
    label: 'Massa muscular reduzida',
    question: 'O paciente tem massa muscular reduzida?',
  },
  {
    group: 'etiologic',
    id: 'intake',
    label: 'Ingestão ou absorção reduzida',
    question: 'O paciente tem ingestão ou absorção de alimentos reduzida?',
  },
  {
    group: 'etiologic',
    id: 'inflammation',
    label: 'Inflamação ou doença',
    question: 'O paciente tem inflamação ou doença associada?',
  },
];

export const GLIM_TITLE = 'GLIM';

export type GlimAnswers = Readonly<Record<GlimCriterionId, boolean>>;

/** "1,0,1,1,0" (na ordem de `GLIM_CRITERIA`). */
export function encodeGlim(answers: GlimAnswers): string {
  return GLIM_CRITERIA.map(c => (answers[c.id] ? '1' : '0')).join(',');
}

/** `null` quando o texto não é um registro de critérios (itens antigos só têm o valor). */
export function decodeGlim(text: string): GlimAnswers | null {
  if (!/^[01](,[01]){4}$/u.test(text)) {
    return null;
  }
  const bits = text.split(',');

  return Object.fromEntries(GLIM_CRITERIA.map((c, i) => [c.id, bits[i] === '1'])) as GlimAnswers;
}

/** Diagnóstico confirmado: ao menos um critério fenotípico e um etiológico positivos. */
export function glimConfirmed(answers: GlimAnswers): boolean {
  const positive = (group: GlimGroup): boolean => GLIM_CRITERIA.some(c => c.group === group && answers[c.id]);

  return positive('phenotypic') && positive('etiologic');
}
