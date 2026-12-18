import { HttpClient, HttpParams } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { environment } from '@environments/environment';
import { firstValueFrom } from 'rxjs';

/** Estado do dia de um paciente numa via: sem conduta (sem registro), a lançar ou já lançado no sistema do hospital. */
export type LaunchState = 'launched' | 'to-launch';

/** `LancamentoResponse` do backend. */
export interface LaunchDto {
  readonly pacienteId: number;
  readonly via: string;
  readonly estado: 'A_LANCAR' | 'LANCADO';
  readonly nome?: string | null;
}

/** AAAA-MM-DD no calendário local. */
function isoDay(day: Date): string {
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
}

/**
 * "A lançar / Lançado" (Thiago, 2026-12-18): sem integração com o sistema do hospital, o profissional copia o texto do
 * Conductia e cola lá. Conduta ou prescrição nova vira "a lançar"; ao colar, o profissional marca "lançado". O registro
 * nunca bloqueia o salvamento clínico: falha de rede só deixa o estado como estava.
 */
@Injectable({ providedIn: 'root' })
export class LaunchService {
  /** Estado do dia por paciente e via: chave `idDoPaciente:via`. */
  readonly states = signal<ReadonlyMap<string, LaunchState>>(new Map());
  /** Quantos pacientes têm algo a lançar hoje. */
  readonly toLaunchCount = computed(() => {
    const ids = new Set<string>();

    for (const [key, state] of this.states()) {
      if (state === 'to-launch') {
        ids.add(key.split(':')[0]);
      }
    }

    return ids.size;
  });

  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiBaseUrl}/v1/lancamentos`;

  /** Lê o dia do hospital; falha ou sem HTTP mantém o que já está. */
  async refresh(hospitalId: number, day: Date): Promise<void> {
    try {
      const params = new HttpParams().set('hospitalId', hospitalId).set('dia', isoDay(day));
      const list = await firstValueFrom(this.http.get<readonly LaunchDto[]>(this.url, { params }));

      this.states.set(
        new Map(list.map(l => [`${l.pacienteId}:${l.via}`, l.estado === 'LANCADO' ? 'launched' : 'to-launch'])),
      );
    } catch {
      // mantém o estado exibido
    }
  }

  /** Resumo do paciente: a lançar se alguma via tem algo novo; lançado se todas as vias registradas foram lançadas. */
  statusOf(patientId: string): LaunchState | null {
    const mine = [...this.states()].filter(([key]) => key.startsWith(`${patientId}:`)).map(([, state]) => state);

    if (mine.length === 0) {
      return null;
    }

    return mine.includes('to-launch') ? 'to-launch' : 'launched';
  }

  /** Há algo novo para copiar (conduta ou prescrição salva). */
  markToLaunch(patientId: string, via: string, day: Date): Promise<void> {
    return this.set(patientId, via, day, 'to-launch');
  }

  /** O profissional colou no sistema do hospital. */
  markLaunched(patientId: string, via: string, day: Date): Promise<void> {
    return this.set(patientId, via, day, 'launched');
  }

  private async set(patientId: string, via: string, day: Date, state: LaunchState): Promise<void> {
    try {
      const params = new HttpParams().set('dia', isoDay(day));

      await firstValueFrom(
        this.http.put<LaunchDto>(
          `${this.url}/${patientId}/${via}`,
          { estado: state === 'launched' ? 'LANCADO' : 'A_LANCAR' },
          { params },
        ),
      );
      this.states.update(map => new Map(map).set(`${patientId}:${via}`, state));
    } catch {
      // não bloqueia o fluxo clínico
    }
  }
}
