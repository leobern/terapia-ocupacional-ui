import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '@environments/environment';
import { firstValueFrom } from 'rxjs';

import { type ClinicalParams, DEFAULT_CLINICAL_PARAMS } from './clinical-rules';

/** Corpo de `/v1/hospitais/{id}/parametros-clinicos` (nomes do backend). */
export type ParamsDto = Readonly<Record<string, number>>;

/** Do corpo do backend para os parâmetros da UI; o que faltar ou não for número usa o padrão. */
export function toClinicalParams(dto: ParamsDto): ClinicalParams {
  const pick = (key: string, fallback: number): number => (Number.isFinite(dto[key]) ? dto[key] : fallback);
  const d = DEFAULT_CLINICAL_PARAMS;

  return {
    adjustedFactor: pick('fatorPesoAjustado', d.adjustedFactor),
    attentionDay: pick('diaAtencao', d.attentionDay),
    diarrheaLiquid: pick('liquidasDiarreia', d.diarrheaLiquid),
    highOstomyMl24h: pick('altoDebitoOstomiaMl', d.highOstomyMl24h),
    highSngMl24h: pick('altoDebitoSngMl', d.highSngMl24h),
    keptNoLaunch: pick('mantidaNaoLancar', d.keptNoLaunch),
    lowReceivedPct: pick('recebidoBaixoPct', d.lowReceivedPct),
    mandatoryDay: pick('diaAcaoObrigatoria', d.mandatoryDay),
    referenceBmi: pick('imcReferencia', d.referenceBmi),
    targetCutoffPct: pick('corteEmMetaPct', d.targetCutoffPct),
  };
}

/**
 * Parâmetros clínicos que o gestor ajusta por hospital. Lê uma vez por hospital e guarda; sem rede, sem permissão ou
 * sem HTTP disponível, vale o padrão: a tela nunca fica sem regra.
 */
@Injectable({ providedIn: 'root' })
export class ClinicalParamsService {
  private readonly http = inject(HttpClient, { optional: true });
  private readonly cache = new Map<number, Promise<ClinicalParams>>();

  forHospital(hospitalId: number): Promise<ClinicalParams> {
    const known = this.cache.get(hospitalId);

    if (known !== undefined) {
      return known;
    }
    const loading = this.read(hospitalId);

    this.cache.set(hospitalId, loading);

    return loading;
  }

  /** Parâmetros em nomes do backend, para o formulário do gestor (sempre do servidor, sem cache). */
  async readRaw(hospitalId: number): Promise<ParamsDto> {
    return firstValueFrom(this.requireHttp().get<ParamsDto>(this.url(hospitalId)));
  }

  /** Grava só os parâmetros enviados; a leitura da lista e da Home passa a ver os novos valores. */
  async save(hospitalId: number, changes: ParamsDto): Promise<ParamsDto> {
    const saved = await firstValueFrom(this.requireHttp().put<ParamsDto>(this.url(hospitalId), changes));

    this.cache.delete(hospitalId);

    return saved;
  }

  private url(hospitalId: number): string {
    return `${environment.apiBaseUrl}/v1/hospitais/${hospitalId}/parametros-clinicos`;
  }

  private requireHttp(): HttpClient {
    if (this.http === null) {
      throw new Error('HttpClient indisponível');
    }

    return this.http;
  }

  private async read(hospitalId: number): Promise<ClinicalParams> {
    if (this.http === null) {
      return DEFAULT_CLINICAL_PARAMS;
    }
    try {
      return toClinicalParams(await firstValueFrom(this.http.get<ParamsDto>(this.url(hospitalId))));
    } catch {
      return DEFAULT_CLINICAL_PARAMS;
    }
  }
}
