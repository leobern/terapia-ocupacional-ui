import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '@environments/environment';
import { finalize, firstValueFrom, fromEvent, NEVER, type Observable, takeUntil, timeout } from 'rxjs';

import { ActiveHospital } from './active-hospital';
import { ConnectivityService } from './connectivity.service';
import { FormAssistant, type FormAssistResult, type FormAssistWarning } from './form-assistant';
import { type FormValues } from './screen-actions.service';

/** Espera máxima pelos campos, contada do envio (FR-015). */
export const ASSIST_TIMEOUT_MS = 60_000;

/**
 * Espera enquanto o serviço ainda está acordando (o aquecimento não voltou). PROVISÓRIO até a T006 medir a partida a
 * frio no Cloud Run: cobre os 180 s que o backend espera no primeiro uso.
 */
export const ASSIST_FIRST_USE_TIMEOUT_MS = 200_000;

/** Resposta de `POST /api/v1/assistente/preenchimentos` (openapi/assistente-api.yaml). */
interface PreenchimentoResponse {
  readonly valores: FormValues;
  readonly avisos: readonly { readonly campo?: string | null; readonly codigo: FormAssistWarning['code'] }[];
  readonly versao: string;
}

/**
 * Preenchimento real pelo backend. Só devolve os valores ditos, para o profissional revisar: nada é salvo aqui. Sem
 * hospital devolve `null`; sem rede, IA indisponível ou tempo esgotado rejeita.
 */
@Injectable()
export class HttpFormAssistant extends FormAssistant {
  private readonly http = inject(HttpClient);
  private readonly connectivity = inject(ConnectivityService);
  private readonly hospital = inject(ActiveHospital);
  private readonly url = `${environment.apiBaseUrl}/v1/assistente`;
  /** Aquecimentos ainda sem resposta: enquanto houver, o serviço pode estar partindo a frio. */
  private warming = 0;

  async fill(formId: string, text: string, signal?: AbortSignal): Promise<FormAssistResult | null> {
    if (!this.connectivity.online()) {
      throw new Error('O preenchimento por IA exige conexão');
    }
    const hospitalId = this.hospital.id();

    if (hospitalId === null) {
      return null;
    }
    const aborted: Observable<unknown> = signal ? fromEvent(signal, 'abort') : NEVER;
    const response = await firstValueFrom(
      this.http
        .post<PreenchimentoResponse>(`${this.url}/preenchimentos`, { formId, hospitalId, texto: text })
        .pipe(timeout(this.warming > 0 ? ASSIST_FIRST_USE_TIMEOUT_MS : ASSIST_TIMEOUT_MS), takeUntil(aborted)),
    );

    return {
      values: response.valores,
      version: response.versao,
      warnings: response.avisos.map(aviso => ({ code: aviso.codigo, field: aviso.campo ?? null })),
    };
  }

  warmUp(formId: string): void {
    const hospitalId = this.hospital.id();

    if (hospitalId === null || !this.connectivity.online()) {
      return;
    }
    this.warming++;
    this.http
      .post(`${this.url}/aquecer`, { formId, hospitalId })
      .pipe(
        timeout(ASSIST_FIRST_USE_TIMEOUT_MS),
        finalize(() => this.warming--),
      )
      // o aquecimento é só uma cortesia: a falha aparece no preenchimento
      .subscribe({ error: () => undefined });
  }
}
