import { type CreateDoctorRequest, type DoctorContact } from './responsible-doctor';

/**
 * Médicos e contatos globais da plataforma (visíveis em todos os hospitais). `create` rejeita com `DoctorFieldError`
 * quando o servidor recusa um campo; qualquer outro erro é falha genérica.
 */
export abstract class DoctorContactPort {
  /** Médicos com conta e contatos externos, em ordem alfabética. */
  abstract list(): Promise<readonly DoctorContact[]>;
  abstract create(request: CreateDoctorRequest): Promise<DoctorContact>;
  /** Troca o médico responsável de um paciente já cadastrado; devolve o médico escolhido. */
  abstract assign(patientId: string, doctor: DoctorContact): Promise<DoctorContact>;
}
