import { type PatientSex } from './patient-registration.rules';

export interface CreatePatientRequest {
  /** Hospital ativo na sessão: o paciente fica vinculado exclusivamente a ele (RN-04). */
  readonly hospitalId: number;
  // Jornada do médico (2026-12-07): nada é obrigatório; vai só o que foi informado.
  readonly fullName?: string;
  /** `aaaa-mm-dd`. */
  readonly birthDate?: string;
  readonly sex?: PatientSex;
  readonly medicalRecordNumber?: string;
  /** Médico responsável: id de um item de `GET /api/v1/medicos`. */
  readonly responsibleDoctorId?: number;
}

export interface CreatedPatient {
  readonly id: number;
  readonly hospitalId: number;
  readonly fullName: string | null;
  readonly birthDate: string | null;
  readonly sex: PatientSex | null;
  readonly medicalRecordNumber: string | null;
  readonly createdAt: string;
}

/** Campos que o servidor pode rejeitar (422; `medicalRecordNumber` no 409 de SAME em uso, MSG-07). */
export type PatientField = 'fullName' | 'birthDate' | 'sex' | 'medicalRecordNumber' | 'responsibleDoctorId';

/** Validação rejeitada pelo servidor: `field` indica a pergunta a repetir e `message` (se houver) o texto a exibir. */
export class PatientFieldError extends Error {
  constructor(
    readonly field: PatientField,
    readonly code: string,
    message = '',
  ) {
    super(message);
  }
}

/**
 * Fronteira de criação do paciente (registro mestre do hospital). Rejeita com `PatientFieldError`
 * quando o servidor recusa um campo; qualquer outro erro é falha genérica.
 */
export abstract class PatientCreationPort {
  abstract create(request: CreatePatientRequest): Promise<CreatedPatient>;
}
