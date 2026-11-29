import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '@environments/environment';
import { firstValueFrom } from 'rxjs';

import { isApiPatientId } from '../patient-hub/api-patient-hub-source';
import { DoctorContactPort } from './doctor-contact.port';
import { type CreateDoctorRequest, type DoctorContact, type DoctorField, DoctorFieldError } from './responsible-doctor';

const FIELDS: readonly DoctorField[] = ['name', 'specialty', 'phone'];

/**
 * Médicos e contatos reais: `GET`/`POST /api/v1/medicos` (`listMedicos`, `createMedicoContato`, openapi/pacientes-api.yaml).
 * 422 vira `DoctorFieldError` (campo + código + texto do servidor); os demais erros sobem como estão.
 */
@Injectable()
export class DoctorContactApiService extends DoctorContactPort {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiBaseUrl}/v1/medicos`;

  list(): Promise<readonly DoctorContact[]> {
    return firstValueFrom(this.http.get<readonly DoctorContact[]>(this.url));
  }

  async create(request: CreateDoctorRequest): Promise<DoctorContact> {
    try {
      return await firstValueFrom(this.http.post<DoctorContact>(this.url, request));
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 422) {
        const body = error.error as { field?: string; code?: string; message?: string } | null;
        const field = FIELDS.find(f => f === body?.field);

        if (field) {
          throw new DoctorFieldError(field, body?.code ?? '', body?.message ?? '');
        }
      }
      throw error;
    }
  }

  /** `PUT /api/v1/pacientes/{id}/medico-responsavel` (`changeMedicoResponsavel`); ids de exemplo não chamam a API. */
  async assign(patientId: string, doctor: DoctorContact): Promise<DoctorContact> {
    if (!isApiPatientId(patientId)) {
      return doctor;
    }

    return firstValueFrom(
      this.http.put<DoctorContact>(`${environment.apiBaseUrl}/v1/pacientes/${patientId}/medico-responsavel`, {
        responsibleDoctorId: doctor.id,
      }),
    );
  }
}
