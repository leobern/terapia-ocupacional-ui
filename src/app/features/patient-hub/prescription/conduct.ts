import { type RecordEntry } from '../dynamic-area/record-entries.models';

/** Conduta do dia por terapia (PRE): manter, progredir, reduzir, desmamar, suspender; ou "não iniciou" quando prescrita. */
export type ConductAction = 'keep' | 'progress' | 'reduce' | 'wean' | 'suspend' | 'not-started';

export const CONDUCT_OPTIONS: readonly { readonly id: ConductAction; readonly label: string }[] = [
  { id: 'keep', label: 'Manter' },
  { id: 'progress', label: 'Progredir' },
  { id: 'reduce', label: 'Reduzir' },
  { id: 'wean', label: 'Desmamar' },
  { id: 'suspend', label: 'Suspender' },
  { id: 'not-started', label: 'Não iniciou' },
];

/** Reduzir, suspender e "não iniciou" exigem o motivo escrito (um único tipo de notificação ao médico). */
export function conductNeedsReason(action: ConductAction): boolean {
  return action === 'reduce' || action === 'suspend' || action === 'not-started';
}

/** Id do card de conduta no armazenamento de entradas, por via (NE, NP...). */
export function conductRecordId(route: string): string {
  return `conduct:${route}`;
}

export function conductLabel(action: string): string {
  return CONDUCT_OPTIONS.find(o => o.id === action)?.label ?? action;
}

/** "Manter · Michelle · 17/12 09:40": o que foi decidido, por quem e quando. */
export function describeConduct(entry: RecordEntry): string {
  const first = entry.author.split(' ').find(part => part !== 'Dr.' && part !== 'Dra.') ?? entry.author;
  const date = `${entry.day.slice(8, 10)}/${entry.day.slice(5, 7)}`;
  const when = entry.time === null ? date : `${date} ${entry.time}`;

  const start = entry.fields['startDate'] as string | undefined;
  const startText = start === undefined ? '' : ` · início ${start.slice(8, 10)}/${start.slice(5, 7)}`;

  return `${conductLabel(entry.fields['action'] ?? '')}${startText} · ${first} · ${when}`;
}
