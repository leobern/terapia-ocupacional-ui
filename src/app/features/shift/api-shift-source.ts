import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '@environments/environment';
import { firstValueFrom } from 'rxjs';

import { Shift, ShiftStartRequest } from './shift.models';
import { ShiftSource } from './shift-source';

/** `TurnoResponse` do backend. */
export interface TurnoDto {
  readonly id: number;
  readonly hospitalId: number;
  readonly usuarioId: number;
  readonly nome: string;
  readonly perfil: string;
  readonly iniciadoEm: string;
  readonly pacienteIds: readonly number[];
}

const PROFILE_LABEL: Readonly<Record<string, string>> = {
  ADMIN: 'Administrador',
  GESTOR: 'Gestor',
  MEDICO: 'Médico',
  RECECIONISTA: 'Recepção',
  TERAPEUTA: 'Equipe multiprofissional',
};

export function toShift(dto: TurnoDto): Shift {
  return {
    hospitalId: dto.hospitalId,
    id: String(dto.id),
    patientIds: dto.pacienteIds.map(String),
    professionalName: dto.nome,
    professionalRole: PROFILE_LABEL[dto.perfil] ?? dto.perfil,
    profile: dto.perfil,
    startedAt: dto.iniciadoEm,
    userId: dto.usuarioId,
  };
}

/**
 * Turnos pelo backend (compartilhados entre aparelhos). Escolher pacientes já ocupados por outro profissional do mesmo
 * perfil responde 409 e a chamada rejeita. Encerrar libera os pacientes.
 */
@Injectable()
export class ApiShiftSource extends ShiftSource {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiBaseUrl}/v1/turnos`;

  async listActive(hospitalId: number): Promise<readonly Shift[]> {
    const params = new HttpParams().set('hospitalId', hospitalId);
    const list = await firstValueFrom(this.http.get<readonly TurnoDto[]>(this.url, { params }));

    return list.map(toShift);
  }

  async start(request: ShiftStartRequest): Promise<Shift> {
    const params = new HttpParams().set('hospitalId', request.hospitalId);

    return toShift(await firstValueFrom(this.http.post<TurnoDto>(this.url, null, { params })));
  }

  async selectPatients(shiftId: string, patientIds: readonly string[]): Promise<void> {
    await firstValueFrom(
      this.http.put<TurnoDto>(`${this.url}/${shiftId}/pacientes`, { pacienteIds: patientIds.map(Number) }),
    );
  }

  async end(shiftId: string): Promise<void> {
    await firstValueFrom(this.http.delete(`${this.url}/${shiftId}`));
  }
}
