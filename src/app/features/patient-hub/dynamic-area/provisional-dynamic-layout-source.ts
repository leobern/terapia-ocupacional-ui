import { inject, Injectable } from '@angular/core';

import { NOW } from '../../home/professional-profile';
import {
  type DynamicGroup,
  type DynamicLayout,
  type LayoutColumns,
  type LayoutLock,
  type LayoutVersion,
  LOCK_MINUTES,
} from './dynamic-layout.models';
import { normalizeColumns, setRecordValue } from './dynamic-layout.ops';
import { DynamicLayoutSource, LayoutConflictError, LayoutLockedError } from './dynamic-layout-source';
import { DEFAULT_PRESET, layoutFromPreset } from './layout-presets';
import { type RecordEntry } from './record-entries.models';

const layoutKey = (patientId: string): string => `conductia:dynamic-layout:v1:${patientId}`;
const historyKey = (patientId: string): string => `conductia:dynamic-layout-history:v1:${patientId}`;
const lockKey = (patientId: string): string => `conductia:dynamic-layout-lock:v1:${patientId}`;
const HISTORY_LIMIT = 30;

/** Usuário de desenvolvimento (a pessoa logada vem do backend na fase 2). */
const entriesKey = (patientId: string, recordId: string): string => `dynamic-entries:${patientId}:${recordId}`;
const DEV_USER = 'Dra. Mariana Albuquerque Rezende';

/**
 * Fonte provisória: guarda no navegador (compartilhada por quem usa este navegador), com versão, bloqueio e histórico.
 * Serve para a interface funcionar inteira até o backend existir (ver `docs/artefatos/plano-tela-paciente-dinamica.md`).
 */
@Injectable({ providedIn: 'root' })
export class ProvisionalDynamicLayoutSource extends DynamicLayoutSource {
  private readonly now = inject(NOW);
  private seq = 0;

  entries(patientId: string, recordId: string): Promise<readonly RecordEntry[]> {
    return Promise.resolve(this.readEntries(patientId, recordId));
  }

  addEntry(
    patientId: string,
    recordId: string,
    entry: Pick<RecordEntry, 'day' | 'fields' | 'note' | 'time'>,
  ): Promise<RecordEntry> {
    const created: RecordEntry = {
      ...entry,
      author: DEV_USER,
      id: `e-${this.now().getTime().toString(36)}-${this.seq++}`,
    };

    localStorage.setItem(
      entriesKey(patientId, recordId),
      JSON.stringify([created, ...this.readEntries(patientId, recordId)]),
    );

    return Promise.resolve(created);
  }

  removeEntry(patientId: string, recordId: string, entryId: string): Promise<void> {
    const rest = this.readEntries(patientId, recordId).filter(e => e.id !== entryId);

    localStorage.setItem(entriesKey(patientId, recordId), JSON.stringify(rest));

    return Promise.resolve();
  }

  load(patientId: string): Promise<DynamicLayout> {
    return Promise.resolve(this.read(patientId));
  }

  save(
    patientId: string,
    groups: readonly DynamicGroup[],
    columns: LayoutColumns,
    expectedVersion: number,
    summary: string,
  ): Promise<DynamicLayout> {
    const current = this.read(patientId);

    if (current.version !== expectedVersion) {
      return Promise.reject(new LayoutConflictError());
    }
    const lock = this.readLock(patientId);

    if (lock !== null && lock.holder !== DEV_USER) {
      return Promise.reject(new LayoutLockedError(lock.holder));
    }
    const next: DynamicLayout = {
      ...current,
      columns: normalizeColumns(
        columns,
        groups.map(g => g.id),
      ),
      groups,
      updatedAt: this.now().toISOString(),
      updatedBy: DEV_USER,
      version: current.version + 1,
    };

    this.write(patientId, next);
    this.pushHistory(patientId, { at: next.updatedAt, by: DEV_USER, groups, summary, version: next.version });

    return Promise.resolve(next);
  }

  saveValue(patientId: string, recordId: string, day: string, value: string): Promise<DynamicLayout> {
    const current = this.read(patientId);
    const next: DynamicLayout = { ...current, groups: setRecordValue(current.groups, recordId, day, value) };

    this.write(patientId, next);

    return Promise.resolve(next);
  }

  acquireLock(patientId: string): Promise<LayoutLock> {
    const lock = this.readLock(patientId);

    if (lock !== null && lock.holder !== DEV_USER) {
      return Promise.reject(new LayoutLockedError(lock.holder));
    }
    const mine: LayoutLock = {
      holder: DEV_USER,
      until: new Date(this.now().getTime() + LOCK_MINUTES * 60_000).toISOString(),
    };

    localStorage.setItem(lockKey(patientId), JSON.stringify(mine));

    return Promise.resolve(mine);
  }

  releaseLock(patientId: string): Promise<void> {
    const lock = this.readLock(patientId);

    if (lock?.holder === DEV_USER) {
      localStorage.removeItem(lockKey(patientId));
    }

    return Promise.resolve();
  }

  currentLock(patientId: string): Promise<LayoutLock | null> {
    return Promise.resolve(this.readLock(patientId));
  }

  history(patientId: string): Promise<readonly LayoutVersion[]> {
    return Promise.resolve(this.readHistory(patientId));
  }

  private read(patientId: string): DynamicLayout {
    try {
      const raw = localStorage.getItem(layoutKey(patientId));

      if (raw !== null) {
        const stored = JSON.parse(raw) as DynamicLayout;

        return {
          ...stored,
          columns: normalizeColumns(
            stored.columns,
            stored.groups.map(g => g.id),
          ),
        };
      }
    } catch {
      // dado corrompido: recomeça do preset padrão
    }
    const created = layoutFromPreset(patientId, DEFAULT_PRESET, {
      at: this.now().toISOString(),
      by: DEV_USER,
      newId: () => `${patientId}-${this.seq++}-${this.now().getTime().toString(36)}`,
    });

    this.write(patientId, created);

    return created;
  }

  private readEntries(patientId: string, recordId: string): readonly RecordEntry[] {
    try {
      const raw = localStorage.getItem(entriesKey(patientId, recordId));

      return raw === null ? [] : (JSON.parse(raw) as RecordEntry[]);
    } catch {
      return [];
    }
  }

  private write(patientId: string, layout: DynamicLayout): void {
    localStorage.setItem(layoutKey(patientId), JSON.stringify(layout));
  }

  /** Bloqueio vencido não vale: expira por inatividade. */
  private readLock(patientId: string): LayoutLock | null {
    try {
      const raw = localStorage.getItem(lockKey(patientId));
      const lock = raw === null ? null : (JSON.parse(raw) as LayoutLock);

      return lock !== null && new Date(lock.until).getTime() > this.now().getTime() ? lock : null;
    } catch {
      return null;
    }
  }

  private readHistory(patientId: string): readonly LayoutVersion[] {
    try {
      const raw = localStorage.getItem(historyKey(patientId));

      return raw === null ? [] : (JSON.parse(raw) as LayoutVersion[]);
    } catch {
      return [];
    }
  }

  private pushHistory(patientId: string, version: LayoutVersion): void {
    localStorage.setItem(
      historyKey(patientId),
      JSON.stringify([version, ...this.readHistory(patientId)].slice(0, HISTORY_LIMIT)),
    );
  }
}
