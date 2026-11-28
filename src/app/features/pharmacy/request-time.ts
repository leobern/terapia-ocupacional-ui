const pad = (value: number): string => String(value).padStart(2, '0');

function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** "Hoje, 13:33", "Ontem, 13:33" ou "28/11, 13:33" (mesmo texto do card de notificação). */
export function requestTimeLabel(iso: string, now = new Date()): string {
  const date = new Date(iso);
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);

  if (sameDay(date, now)) {
    return `Hoje, ${time}`;
  }

  const day = sameDay(date, yesterday) ? 'Ontem' : `${pad(date.getDate())}/${pad(date.getMonth() + 1)}`;

  return `${day}, ${time}`;
}
