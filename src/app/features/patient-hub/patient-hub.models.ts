import { TherapyType } from '../patient-list/patient-list.models';

/** Identificação do paciente exibida no cabeçalho do Hub (Figma 4608:4375). */
export interface PatientHubProfile {
  readonly id: string;
  readonly name: string;
  readonly ward: string;
  readonly bed: string;
  /** AAAA-MM-DD */
  /** Nulo quando não informado (nada é obrigatório no cadastro). */
  readonly birthDate: string | null;
  /** `null` = terapia não informada (paciente real: o backend ainda não fornece). */
  readonly therapy: TherapyType | null;
  /** AAAA-MM-DD: início da terapia nutricional; `null` = não informado na internação. */
  readonly therapyStartDate: string | null;
  /** Nome como cadastrado (sem o texto de reserva de `name`); `null` = não informado. */
  readonly fullName?: string | null;
  /** `FEMALE` | `MALE` | `NOT_INFORMED`; `null` = não informado. */
  readonly sex?: string | null;
  /** SAME (prontuário); `null` = não informado. */
  readonly medicalRecordNumber?: string | null;
  /** Dia (AAAA-MM-DD) em que o paciente foi cadastrado: o primeiro dia da faixa de datas (ela cresce a cada dia). */
  readonly registeredAt?: string;
  /** Médico responsável cadastrado com o paciente; `null` nos pacientes anteriores à obrigatoriedade. */
  readonly responsibleDoctor?: ResponsibleDoctor | null;
}

/** Médico responsável (médico da plataforma ou contato externo). `phone` só dígitos, de preferência WhatsApp. */
export interface ResponsibleDoctor {
  readonly name: string;
  readonly specialty: string | null;
  readonly phone: string | null;
}

/** Origem do texto gravado: alimenta a trilha de auditoria feita no backend (Princípio V). */
export type HypothesisOrigin = 'ai' | 'ai-edited' | 'manual';

/** Contrato de gravação da Hipótese/Diagnóstico: autor e data/hora seguem para a trilha de auditoria. */
export interface HypothesisSaveRequest {
  readonly patientId: string;
  readonly text: string;
  readonly origin: HypothesisOrigin;
  readonly author: string;
  /** ISO 8601 */
  readonly at: string;
}
