import { type FormAssistWarning } from '../../services/form-assistant';
import { type FormValues } from '../../services/screen-actions.service';
import { formatBirthDate } from '../../utils/br-date';
import { type RecordField } from './record-form.component';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/u;

export interface AssistProposal {
  /** Campos vazios (ou que já eram da IA) que recebem o valor. */
  readonly applied: Readonly<Record<string, string>>;
  /** Campos com outro valor já preenchido: só trocam se o profissional aceitar (FR-007). */
  readonly suggested: Readonly<Record<string, string>>;
}

/** Valor da IA no formato do campo; `null` = o formulário não tem onde pôr (fora da lista ou vazio). */
function fieldValue(field: RecordField, raw: unknown): string | null {
  if (typeof raw !== 'string' && typeof raw !== 'number') {
    return null;
  }
  const value = String(raw).trim();

  if (value === '' || field.kind === 'multi') {
    return null;
  }
  if (field.kind === 'select') {
    return field.options?.some(o => o.value === value) ? value : null;
  }

  return ISO_DATE.test(value) ? formatBirthDate(value) : value;
}

/** Separa o que entra direto do que precisa de aceite. Só campos que o formulário oferece (FR-004). */
export function proposalOf(
  fields: readonly RecordField[],
  current: Readonly<Record<string, string>>,
  fromAi: ReadonlySet<string>,
  values: FormValues,
): AssistProposal {
  const applied: Record<string, string> = {};
  const suggested: Record<string, string> = {};

  for (const field of fields) {
    const value = fieldValue(field, values[field.id]);

    if (value === null) {
      continue;
    }
    const existing = (current[field.id] ?? '').trim();

    if (existing === '' || (fromAi.has(field.id) && existing !== value)) {
      applied[field.id] = value;
    } else if (existing !== value) {
      suggested[field.id] = value;
    }
  }

  return { applied, suggested };
}

const WARNINGS: Readonly<Record<FormAssistWarning['code'], string>> = {
  CONFIRA_CORRECAO: 'O texto tem uma correção: confira os campos preenchidos.',
  NOME_AMBIGUO: 'Ficou em branco: o nome dito serve para mais de uma opção. Escolha na lista.',
  NOME_DESCONHECIDO: 'Ficou em branco: o nome dito não está na lista. Escolha ou cadastre.',
};

export function warningText(code: FormAssistWarning['code']): string {
  return WARNINGS[code];
}
