import {
  type DynamicGroup,
  type DynamicLayout,
  type LayoutColumns,
  type LayoutLock,
  type LayoutVersion,
} from './dynamic-layout.models';
import { type RecordEntry } from './record-entries.models';

/** Gravação recusada porque outra pessoa gravou antes (a versão lida já não é a atual). */
export class LayoutConflictError extends Error {
  constructor() {
    super('A tela foi reorganizada por outra pessoa.');
    this.name = 'LayoutConflictError';
  }
}

/** Alguém já está organizando a tela: o outro usuário só vê. */
export class LayoutLockedError extends Error {
  constructor(readonly holder: string) {
    super(`${holder} está organizando a tela.`);
    this.name = 'LayoutLockedError';
  }
}

/**
 * Porta da estrutura da tela do paciente (grupos e registros): a mesma para todos os usuários na v1. A gravação informa a
 * versão que leu; se mudou, rejeita com `LayoutConflictError`. Só quem tem o bloqueio de edição grava a estrutura
 * (preencher valores segue livre). Implementação real (API) entra na fase 2, trocando a provisória em `app.config.ts`.
 */
export abstract class DynamicLayoutSource {
  /** Estrutura do paciente; sem estrutura gravada, nasce do preset padrão (versão 1). */
  abstract load(patientId: string): Promise<DynamicLayout>;
  /** Grava a estrutura nova (grupos e colunas) sobre a `expectedVersion` lida e devolve a gravada. */
  abstract save(
    patientId: string,
    groups: readonly DynamicGroup[],
    columns: LayoutColumns,
    expectedVersion: number,
    summary: string,
  ): Promise<DynamicLayout>;
  /** Grava só valores (livre para qualquer usuário, sem versão nem bloqueio). */
  abstract saveValue(patientId: string, recordId: string, day: string, value: string): Promise<DynamicLayout>;
  /** Pede o bloqueio de edição; rejeita com `LayoutLockedError` se outra pessoa está com ele. */
  abstract acquireLock(patientId: string): Promise<LayoutLock>;
  abstract releaseLock(patientId: string): Promise<void>;
  /** Quem está com o bloqueio agora; `null` = ninguém. */
  abstract currentLock(patientId: string): Promise<LayoutLock | null>;
  /** Versões gravadas, da mais recente à mais antiga. */
  abstract history(patientId: string): Promise<readonly LayoutVersion[]>;
  /** Entradas do card, da mais recente à mais antiga (várias por dia, campos nomeados). */
  abstract entries(patientId: string, recordId: string): Promise<readonly RecordEntry[]>;
  /** Registra uma entrada (qualquer profissional, a qualquer hora) e devolve a gravada, com o autor. */
  abstract addEntry(
    patientId: string,
    recordId: string,
    entry: Pick<RecordEntry, 'day' | 'fields' | 'note' | 'time'>,
  ): Promise<RecordEntry>;
  abstract removeEntry(patientId: string, recordId: string, entryId: string): Promise<void>;
}
