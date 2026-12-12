import { type FormValues } from './screen-actions.service';

/** O que o usuário disse para preencher um cadastro: texto em linguagem natural ou o áudio gravado. */
export interface FormAssistInput {
  readonly text?: string;
  readonly audio?: Blob;
}

/** Aviso sobre um campo (ou sobre o ditado todo, com `field` nulo) para o usuário conferir. */
export interface FormAssistWarning {
  readonly field: string | null;
  readonly code: 'NOME_AMBIGUO' | 'NOME_DESCONHECIDO' | 'CONFIRA_CORRECAO';
}

export interface FormAssistResult {
  readonly values: FormValues;
  readonly warnings: readonly FormAssistWarning[];
  /** Versão das instruções que geraram o preenchimento. */
  readonly version: string;
}

/**
 * Porta do preenchimento de cadastro por IA (texto em linguagem natural → valores dos campos). O áudio é transcrito
 * antes, por quem chama. A IA só PREENCHE o formulário, que o usuário revisa e envia; o cadastro manual sempre existe
 * (sem IA ou sem internet). Devolver `null` (ou rejeitar) = a IA não conseguiu: o formulário fica como está.
 */
export abstract class FormAssistant {
  /** `signal` abortado = a resposta não interessa mais (o formulário fechou). */
  abstract fill(formId: string, text: string, signal?: AbortSignal): Promise<FormAssistResult | null>;

  /** Ao abrir um cadastro: acorda o serviço de IA sem bloquear a tela. */
  abstract warmUp(formId: string): void;
}
