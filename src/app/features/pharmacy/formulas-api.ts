import { Formula, FormulaRequest } from './formulas.models';

/**
 * Fronteira do catálogo de fórmulas e da padronização por hospital (FR-004..FR-006).
 * `HttpFormulasApi` (API real, em todos os ambientes) é a implementação de `app.config.ts`; ela delega a
 * `ProvisionalFormulasApi` quando o hospital ou o paciente é de exemplo (id sem correspondente no backend).
 */
export abstract class FormulasApi {
  /** Catálogo compartilhado, com `standardized` calculado para o hospital. */
  abstract list(hospitalId: number): Promise<readonly Formula[]>;
  /**
   * Fórmulas padronizadas no hospital do paciente, somente leitura, para o editor da prescrição (qualquer perfil
   * com acesso ao paciente, não só o gestor). `standardized` é sempre verdadeiro; fórmula sem densidade vem na lista.
   */
  abstract listStandardizedForPatient(patientId: string, hospitalId: number): Promise<readonly Formula[]>;
  /** Padroniza/desmarca a fórmula só no hospital informado; rejeita em caso de falha. */
  abstract setStandardized(hospitalId: number, formulaId: string, standardized: boolean): Promise<void>;
  /** Pedidos de inclusão do hospital, do mais recente para o mais antigo. */
  abstract listRequests(hospitalId: number): Promise<readonly FormulaRequest[]>;
  /** O administrador decide um pedido pendente: incluir (a equipe cadastra a fórmula) ou não incluir. */
  abstract decideRequest(hospitalId: number, requestId: string, include: boolean): Promise<void>;
  /** Registra o pedido de inclusão de fórmula nova (hospital, descrição); tratado manualmente pela equipe, sem fluxo de aprovação (FR-009). */
  abstract requestFormula(hospitalId: number, description: string): Promise<void>;
}
