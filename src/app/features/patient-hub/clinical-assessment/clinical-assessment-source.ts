import { ClinicalAssessment } from './clinical-assessment.models';

/** Uma medição de um item: o valor que ele tinha em uma versão gravada da avaliação. */
export interface ClinicalItemPoint {
  /** Data/hora da gravação (ISO). */
  readonly at: string;
  readonly value: string;
}

/**
 * Porta de leitura e gravação da avaliação clínica do paciente (tipo de TN, dispositivo, peso, altura e itens livres).
 * Sem contrato de API ainda: a implementação real substitui a provisória em `app.config.ts`. Ambos rejeitam em falha.
 * A trilha de auditoria (autor e data/hora de cada alteração) é feita no backend.
 */
export abstract class ClinicalAssessmentSource {
  abstract load(patientId: string): Promise<ClinicalAssessment>;
  abstract save(patientId: string, assessment: ClinicalAssessment): Promise<void>;
  /** Medições reais de um item, da mais antiga à atual; sem histórico, lista vazia. */
  abstract history(patientId: string, itemId: string): Promise<readonly ClinicalItemPoint[]>;
}
