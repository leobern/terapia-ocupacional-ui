import { signal } from '@angular/core';

import { type DataTableSortDirection } from './data-table.component';

export type DataTableSortValue = string | number | null;

/**
 * Ordenação das colunas da `app-data-table` (clicar no título ordena; clicar de novo inverte), a mesma da lista de
 * Pacientes. A tela guarda uma instância, passa `key()`/`dir()` à tabela, liga `(sortChange)` a `toggle` e ordena as
 * linhas com `apply`, dizendo como ler o valor de cada coluna. Texto compara sem acento nem caixa; vazio vai sempre
 * para o fim.
 */
export class DataTableSort<T> {
  readonly key = signal<string | null>(null);
  readonly dir = signal<DataTableSortDirection>('asc');

  /** Título clicado: nova coluna ordena crescente; a mesma coluna alterna a direção. */
  toggle(key: string): void {
    if (this.key() === key) {
      this.dir.update(current => (current === 'asc' ? 'desc' : 'asc'));
    } else {
      this.key.set(key);
      this.dir.set('asc');
    }
  }

  apply(rows: readonly T[], values: Readonly<Record<string, (row: T) => DataTableSortValue>>): readonly T[] {
    const read = this.key() === null ? undefined : values[this.key() as string];

    if (read === undefined) {
      return rows;
    }
    const sign = this.dir() === 'asc' ? 1 : -1;

    return [...rows].sort((a, b) => {
      const left = read(a);
      const right = read(b);

      if (left === null && right === null) {
        return 0;
      }
      if (left === null || right === null) {
        return left === null ? 1 : -1;
      }
      const order =
        typeof left === 'number' && typeof right === 'number'
          ? left - right
          : String(left).localeCompare(String(right), 'pt-BR', { sensitivity: 'base' });

      return order * sign;
    });
  }
}
