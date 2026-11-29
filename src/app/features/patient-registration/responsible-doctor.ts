/**
 * Médico responsável do paciente (Thiago, 2026-11-29): obrigatório no cadastro. Pode ser um médico/contato já
 * cadastrado (global, de qualquer hospital) ou um novo contato (nome, especialidade e telefone/WhatsApp) criado por
 * quem cadastra o paciente. O contato novo não precisa ter conta; se tiver uma depois, o servidor vincula.
 */

/** Médico ou contato da plataforma (`MedicoContato` de openapi/pacientes-api.yaml). */
export interface DoctorContact {
  readonly id: number;
  readonly name: string;
  readonly specialty: string | null;
  /** Só dígitos, de preferência WhatsApp. */
  readonly phone: string | null;
  /** Tem conta na plataforma (senão é só um contato). */
  readonly onPlatform: boolean;
}

export interface CreateDoctorRequest {
  readonly name: string;
  readonly specialty: string;
  readonly phone: string;
}

/** Campos que o servidor pode rejeitar ao criar o contato (422). */
export type DoctorField = 'name' | 'specialty' | 'phone';

/** Validação do servidor: `field` indica a pergunta a repetir e `message` (se houver) o texto a exibir. */
export class DoctorFieldError extends Error {
  constructor(
    readonly field: DoctorField,
    readonly code: string,
    message = '',
  ) {
    super(message);
  }
}

/** Resposta da pergunta "Quem é o médico responsável?": um já cadastrado (`id:12`) ou um nome novo (`new:Ana Lima`). */
export type DoctorChoice =
  { readonly kind: 'existing'; readonly id: number } | { readonly kind: 'new'; readonly name: string };

export type DoctorRuleCode =
  | 'diagnosisRequired'
  | 'diagnosisTooLong'
  | 'doctorAmbiguous'
  | 'doctorFullName'
  | 'doctorTooLong'
  | 'phoneInvalid'
  | 'specialtyRequired'
  | 'specialtyTooLong';

export type DoctorRuleResult<T> = { readonly value: T } | { readonly code: DoctorRuleCode };

export const DIAGNOSIS_MAX = 20_000;
const NAME_MAX = 150;
const SPECIALTY_MAX = 100;
const MIN_QUERY = 3;

const plain = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/gu, '')
    .toLowerCase()
    .replace(/\b(dr|dra)\b\.?/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();

/** Diagnóstico de internação: texto obrigatório (é o mesmo do card Diagnóstico da tela do Paciente). */
export function validateDiagnosis(raw: string): DoctorRuleResult<string> {
  const text = raw.trim();

  if (text === '') {
    return { code: 'diagnosisRequired' };
  }

  return text.length > DIAGNOSIS_MAX ? { code: 'diagnosisTooLong' } : { value: text };
}

/** Texto guardado na resposta da conversa: `id:12` ou `new:Nome`. */
export function encodeDoctorChoice(choice: DoctorChoice): string {
  return choice.kind === 'existing' ? `id:${String(choice.id)}` : `new:${choice.name}`;
}

export function decodeDoctorChoice(value: string | undefined): DoctorChoice | null {
  if (value?.startsWith('id:')) {
    const id = Number(value.slice(3));

    return Number.isInteger(id) ? { id, kind: 'existing' } : null;
  }

  return value?.startsWith('new:') ? { kind: 'new', name: value.slice(4) } : null;
}

/**
 * Resolve o que o usuário respondeu: um chip (`id:12`), o nome exato de um cadastrado, parte do nome que bate com um só,
 * ou um nome novo (nome e sobrenome). "Dr."/"Dra." são ignorados na comparação.
 */
export function matchDoctor(raw: string, doctors: readonly DoctorContact[]): DoctorRuleResult<DoctorChoice> {
  const typed = raw.trim();
  const chip = decodeDoctorChoice(typed);

  if (chip?.kind === 'existing' && doctors.some(d => d.id === chip.id)) {
    return { value: chip };
  }
  const query = plain(typed);
  const exact = doctors.filter(d => plain(d.name) === query);

  if (exact.length === 1) {
    return { value: { id: exact[0].id, kind: 'existing' } };
  }
  const partial = query.length >= MIN_QUERY ? doctors.filter(d => plain(d.name).includes(query)) : [];

  if (partial.length === 1) {
    return { value: { id: partial[0].id, kind: 'existing' } };
  }

  if (exact.length > 1 || partial.length > 1) {
    return { code: 'doctorAmbiguous' };
  }

  if (typed.length > NAME_MAX) {
    return { code: 'doctorTooLong' };
  }

  // Nome novo: precisa de nome e sobrenome (sem contar "Dr."/"Dra.").
  return query.split(' ').length >= 2 ? { value: { kind: 'new', name: typed } } : { code: 'doctorFullName' };
}

export function validateSpecialty(raw: string): DoctorRuleResult<string> {
  const text = raw.trim();

  if (text === '') {
    return { code: 'specialtyRequired' };
  }

  return text.length > SPECIALTY_MAX ? { code: 'specialtyTooLong' } : { value: text };
}

/** Telefone com DDD (10 a 13 dígitos, com ou sem o 55); aceita máscara e devolve só dígitos. */
export function validatePhone(raw: string): DoctorRuleResult<string> {
  const digits = raw.replace(/\D/gu, '');

  return digits.length >= 10 && digits.length <= 13 ? { value: digits } : { code: 'phoneInvalid' };
}

/** "(11) 99999-8888" a partir dos dígitos (com ou sem o 55); outro tamanho volta como veio. */
export function formatPhone(digits: string): string {
  const local = digits.length > 11 && digits.startsWith('55') ? digits.slice(2) : digits;

  if (local.length === 11) {
    return `(${local.slice(0, 2)}) ${local.slice(2, 7)}-${local.slice(7)}`;
  }

  return local.length === 10 ? `(${local.slice(0, 2)}) ${local.slice(2, 6)}-${local.slice(6)}` : digits;
}

/** Nome sem o título "Dr."/"Dra." (ex.: "Dr. Carlos Lima" → "Carlos Lima"). */
export function withoutDoctorTitle(name: string): string {
  return name
    .replace(/\b(dr|dra)\b\.?/giu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
}

/** Link do WhatsApp a partir dos dígitos; sem o código do país (10 ou 11 dígitos) assume o Brasil (55). */
export function whatsappUrl(digits: string): string {
  const international = digits.length <= 11 ? '55' + digits : digits;

  return `https://wa.me/${international}`;
}

/** Iniciais para o avatar: primeira e última, sem "Dr."/"Dra." (ex.: "Dr. Carlos Eduardo Lima" → "CL"). */
export function doctorInitials(name: string): string {
  const parts = withoutDoctorTitle(name)
    .split(' ')
    .filter(p => p !== '');

  if (parts.length === 0) {
    return '';
  }
  const first = parts[0].charAt(0);
  const last = parts.length > 1 ? parts[parts.length - 1].charAt(0) : '';

  return (first + last).toUpperCase();
}
