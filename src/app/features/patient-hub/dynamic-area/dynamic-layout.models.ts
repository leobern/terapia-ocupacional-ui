import { type StatusRange } from '../clinical-assessment/clinical-assessment.models';

/** Limites da área dinâmica (Thiago, 2026-12-14). */
export const MAX_GROUPS = 4;
export const MAX_RECORDS_PER_GROUP = 20;

/** Largura mínima de um tile: abaixo dela a fração sobe para a seguinte (25% → 50% → 100%), sem cortar texto. */
export const MIN_TILE_PX = 88;

/** Largura do tile em fração da largura do grupo. */
export type TileSize = 25 | 50 | 75 | 100;
export const TILE_SIZES: readonly TileSize[] = [25, 50, 75, 100];

/** Tipo dos registros criados do zero (título, valor, unidade e faixas); os demais são os tipos pré-prontos do catálogo. */
export const FREE_TYPE = 'free';

/**
 * Registro (tile) de um grupo. A estrutura é a mesma em todas as datas; o valor vem por data (`values`, AAAA-MM-DD):
 * numa data o tile mostra o último valor informado até ela e, antes da primeira medição, fica "sem dado".
 */
export interface DynamicRecord {
  readonly id: string;
  readonly typeId: string;
  readonly title: string;
  readonly unit: string;
  readonly size: TileSize;
  readonly ranges: readonly StatusRange[];
  readonly values: Readonly<Record<string, string>>;
}

export interface DynamicGroup {
  readonly id: string;
  readonly title: string;
  readonly records: readonly DynamicRecord[];
}

/** Cards fixos da tela: ficam na tela e só os grupos se movem em volta deles. */
export const FIXED_ITEMS = ['patient', 'diagnosis', 'evolutions', 'messages', 'follow-up'] as const;
export type FixedItem = (typeof FIXED_ITEMS)[number];
/** Colunas da tela do paciente no desktop (no celular empilham na mesma ordem). */
export const COLUMN_COUNT = 3;

/** Itens de cada coluna, de cima para baixo: ids de cards fixos ou de grupos. */
export type LayoutColumns = readonly (readonly string[])[];

/** Estrutura da tela do paciente: igual para todos os usuários na v1 (por usuário na v2). */
export interface DynamicLayout {
  readonly patientId: string;
  /** Sobe a cada gravação; a gravação informa a versão que leu e falha se mudou (conflito). */
  readonly version: number;
  readonly groups: readonly DynamicGroup[];
  /** Em que coluna e posição cada grupo e cada card fixo está. */
  readonly columns: LayoutColumns;
  readonly updatedBy: string;
  /** ISO 8601 */
  readonly updatedAt: string;
}

/** Bloqueio de edição da estrutura: só um usuário organiza por vez; expira por inatividade. */
export interface LayoutLock {
  readonly holder: string;
  /** ISO 8601 */
  readonly until: string;
}

/** Versão gravada da estrutura (histórico e desfazer). */
export interface LayoutVersion {
  readonly version: number;
  readonly at: string;
  readonly by: string;
  /** Resumo do que mudou, em português. */
  readonly summary: string;
  readonly groups: readonly DynamicGroup[];
}

/** Minutos de bloqueio sem atividade (sugestão do Thiago, 2026-12-14). */
export const LOCK_MINUTES = 5;
