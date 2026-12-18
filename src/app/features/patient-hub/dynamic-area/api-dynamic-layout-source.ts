import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '@environments/environment';
import { firstValueFrom } from 'rxjs';

import { isApiPatientId } from '../api-patient-hub-source';
import {
  type DynamicGroup,
  type DynamicLayout,
  type LayoutColumns,
  type LayoutLock,
  type LayoutVersion,
} from './dynamic-layout.models';
import { normalizeColumns } from './dynamic-layout.ops';
import { DynamicLayoutSource, LayoutConflictError, LayoutLockedError } from './dynamic-layout-source';
import { DEFAULT_PRESET, layoutFromPreset } from './layout-presets';
import { ProvisionalDynamicLayoutSource } from './provisional-dynamic-layout-source';
import { type RecordEntry } from './record-entries.models';

/** `LayoutPacienteResponse` de openapi/layout-paciente-api.yaml. */
interface LayoutDto {
  readonly pacienteId: number;
  readonly versao: number;
  readonly grupos: readonly DynamicGroup[];
  readonly colunas: LayoutColumns;
  readonly atualizadoPor?: string;
  readonly atualizadoEm?: string;
}

interface LockDto {
  readonly titular: string;
  readonly ate: string;
}

interface VersionDto {
  readonly versao: number;
  readonly em: string;
  readonly por: string;
  readonly resumo: string;
  readonly grupos: readonly DynamicGroup[];
}

/** `EntradaRegistroResponse` de openapi/layout-paciente-api.yaml. */
interface EntryDto {
  readonly id: number;
  readonly dia: string;
  readonly hora?: string | null;
  readonly campos: Readonly<Record<string, string>>;
  readonly observacao?: string | null;
  readonly autor: string;
}

const UNKNOWN_HOLDER = 'Outra pessoa';

/**
 * Estrutura da tela do Paciente real: `/api/v1/pacientes/{id}/layout`. Sem estrutura gravada (versão 0) a tela nasce do
 * preset padrão, ainda na versão 0, e a primeira gravação a cria. 409 vira `LayoutConflictError` e 423 vira
 * `LayoutLockedError`. Ids de exemplo (não numéricos) seguem no provisório.
 */
@Injectable()
export class ApiDynamicLayoutSource extends DynamicLayoutSource {
  private readonly http = inject(HttpClient);
  private readonly provisional = inject(ProvisionalDynamicLayoutSource);
  private readonly url = `${environment.apiBaseUrl}/v1/pacientes`;
  private seq = 1;

  async load(patientId: string): Promise<DynamicLayout> {
    if (!isApiPatientId(patientId)) {
      return this.provisional.load(patientId);
    }
    const dto = await firstValueFrom(this.http.get<LayoutDto>(this.base(patientId)));

    return dto.versao === 0 ? this.preset(patientId) : this.toLayout(patientId, dto);
  }

  async save(
    patientId: string,
    groups: readonly DynamicGroup[],
    columns: LayoutColumns,
    expectedVersion: number,
    summary: string,
  ): Promise<DynamicLayout> {
    if (!isApiPatientId(patientId)) {
      return this.provisional.save(patientId, groups, columns, expectedVersion, summary);
    }
    try {
      return this.toLayout(
        patientId,
        await firstValueFrom(
          this.http.put<LayoutDto>(this.base(patientId), {
            colunas: columns,
            grupos: groups,
            resumo: summary,
            versaoEsperada: expectedVersion,
          }),
        ),
      );
    } catch (error) {
      throw this.translate(error);
    }
  }

  async saveValue(patientId: string, recordId: string, day: string, value: string): Promise<DynamicLayout> {
    if (!isApiPatientId(patientId)) {
      return this.provisional.saveValue(patientId, recordId, day, value);
    }
    const url = `${this.base(patientId)}/valores`;
    const body = { dia: day, registroId: recordId, valor: value };

    try {
      return this.toLayout(patientId, await firstValueFrom(this.http.put<LayoutDto>(url, body)));
    } catch (error) {
      // Sem estrutura gravada ainda: grava a do padrão (versão 0) e repete o valor.
      if (error instanceof HttpErrorResponse && error.status === 404) {
        await this.persistPreset(patientId);

        return this.toLayout(patientId, await firstValueFrom(this.http.put<LayoutDto>(url, body)));
      }
      throw error;
    }
  }

  async acquireLock(patientId: string): Promise<LayoutLock> {
    if (!isApiPatientId(patientId)) {
      return this.provisional.acquireLock(patientId);
    }
    try {
      return this.toLock(await firstValueFrom(this.http.post<LockDto>(`${this.base(patientId)}/bloqueio`, null)));
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 423) {
        const holder = await this.currentLock(patientId);

        throw new LayoutLockedError(holder?.holder ?? UNKNOWN_HOLDER);
      }
      throw error;
    }
  }

  async releaseLock(patientId: string): Promise<void> {
    if (!isApiPatientId(patientId)) {
      return this.provisional.releaseLock(patientId);
    }
    await firstValueFrom(this.http.delete(`${this.base(patientId)}/bloqueio`));
  }

  async currentLock(patientId: string): Promise<LayoutLock | null> {
    if (!isApiPatientId(patientId)) {
      return this.provisional.currentLock(patientId);
    }
    const dto = await firstValueFrom(this.http.get<LockDto | null>(`${this.base(patientId)}/bloqueio`));

    return dto === null ? null : this.toLock(dto);
  }

  async history(patientId: string): Promise<readonly LayoutVersion[]> {
    if (!isApiPatientId(patientId)) {
      return this.provisional.history(patientId);
    }
    const list = await firstValueFrom(this.http.get<readonly VersionDto[]>(`${this.base(patientId)}/historico`));

    return list.map(v => ({ at: v.em, by: v.por, groups: v.grupos, summary: v.resumo, version: v.versao }));
  }

  async entries(patientId: string, recordId: string): Promise<readonly RecordEntry[]> {
    if (!isApiPatientId(patientId)) {
      return this.provisional.entries(patientId, recordId);
    }
    const list = await firstValueFrom(this.http.get<readonly EntryDto[]>(this.entriesUrl(patientId, recordId)));

    return list.map(dto => this.toEntry(dto));
  }

  async addEntry(
    patientId: string,
    recordId: string,
    entry: Pick<RecordEntry, 'day' | 'fields' | 'note' | 'time'>,
  ): Promise<RecordEntry> {
    if (!isApiPatientId(patientId)) {
      return this.provisional.addEntry(patientId, recordId, entry);
    }

    return this.toEntry(
      await firstValueFrom(
        this.http.post<EntryDto>(this.entriesUrl(patientId, recordId), {
          campos: entry.fields,
          dia: entry.day,
          hora: entry.time,
          observacao: entry.note,
        }),
      ),
    );
  }

  async removeEntry(patientId: string, recordId: string, entryId: string): Promise<void> {
    if (!isApiPatientId(patientId)) {
      return this.provisional.removeEntry(patientId, recordId, entryId);
    }
    await firstValueFrom(this.http.delete(`${this.entriesUrl(patientId, recordId)}/${entryId}`));
  }

  private entriesUrl(patientId: string, recordId: string): string {
    return `${this.base(patientId)}/registros/${encodeURIComponent(recordId)}/entradas`;
  }

  private toEntry(dto: EntryDto): RecordEntry {
    return {
      author: dto.autor,
      day: dto.dia,
      fields: dto.campos,
      id: String(dto.id),
      note: dto.observacao ?? null,
      time: dto.hora == null ? null : dto.hora.slice(0, 5),
    };
  }

  private base(patientId: string): string {
    return `${this.url}/${patientId}/layout`;
  }

  private preset(patientId: string): DynamicLayout {
    const created = layoutFromPreset(patientId, DEFAULT_PRESET, {
      at: new Date().toISOString(),
      by: '',
      newId: () => `${patientId}-${this.seq++}-${Date.now().toString(36)}`,
    });

    return { ...created, version: 0 };
  }

  /** Grava a estrutura do padrão para o paciente ainda sem estrutura (o valor é livre, mas precisa de um card). */
  private async persistPreset(patientId: string): Promise<void> {
    const preset = this.preset(patientId);

    await this.acquireLock(patientId);
    try {
      await this.save(patientId, preset.groups, preset.columns, 0, 'Estrutura padrão criada');
    } finally {
      await this.releaseLock(patientId);
    }
  }

  private toLayout(patientId: string, dto: LayoutDto): DynamicLayout {
    return {
      columns: normalizeColumns(
        dto.colunas,
        dto.grupos.map(g => g.id),
      ),
      groups: dto.grupos,
      patientId,
      updatedAt: dto.atualizadoEm ?? '',
      updatedBy: dto.atualizadoPor ?? '',
      version: dto.versao,
    };
  }

  private toLock(dto: LockDto): LayoutLock {
    return { holder: dto.titular, until: dto.ate };
  }

  private translate(error: unknown): unknown {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 409) {
        return new LayoutConflictError();
      }
      if (error.status === 423) {
        return new LayoutLockedError(UNKNOWN_HOLDER);
      }
    }

    return error;
  }
}
