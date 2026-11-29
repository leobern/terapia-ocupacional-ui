import type { MeasurePoint } from '../charts/measure-chart.component';
import type { ClinicalItemPoint } from './clinical-assessment-source';

/** Número de um valor de item ("4", "4,2", "183–257" → média da faixa); `null` quando não há número. */
export function numericValue(value: string): number | null {
  if (value.trim() === '') {
    return null;
  }
  const parts = value
    .split(/[–-]/)
    .map(part => Number(part.trim().replace(',', '.')))
    .filter(n => Number.isFinite(n));

  if (parts.length === 0) {
    return null;
  }

  return parts.reduce((sum, n) => sum + n, 0) / parts.length;
}

const dayLabel = (iso: string): string => {
  const d = new Date(iso);

  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
};

/**
 * Série de progressão de um item a partir das medições REAIS gravadas (uma por versão da avaliação). Medição sem número
 * é ignorada; com menos de 2 medições não há o que mostrar, então não há série.
 */
export function clinicalItemTrend(points: readonly ClinicalItemPoint[]): readonly MeasurePoint[] {
  const series = points.flatMap((p): MeasurePoint[] => {
    const value = numericValue(p.value);

    return value === null ? [] : [{ label: dayLabel(p.at), value: Math.round(value * 10) / 10 }];
  });

  return series.length < 2 ? [] : series;
}
