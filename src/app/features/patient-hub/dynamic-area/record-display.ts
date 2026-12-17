import type { MeasurePoint } from '../charts/measure-chart.component';
import {
  bodyMassIndex,
  clinicalStatus,
  formatClinicalNumber,
  parseClinicalValue,
  type StatusTone,
} from '../clinical-assessment/clinical-assessment.models';
import { type DynamicGroup, type DynamicRecord } from './dynamic-layout.models';
import { valueOn } from './dynamic-layout.ops';

/** O que o tile mostra numa data: valor (ou `null` = "sem dado"), unidade e status em texto com a cor do ponto. */
export interface RecordDisplay {
  readonly value: string | null;
  readonly unit: string;
  readonly status: { readonly label: string; readonly tone: StatusTone } | null;
}

/** IMC é calculado do peso e da altura que estão na estrutura (um só lugar para trocar a fórmula: `bodyMassIndex`). */
function calculatedBmi(groups: readonly DynamicGroup[], day: string): string | null {
  const all = groups.flatMap(g => g.records);
  const pick = (typeId: string): number | null => {
    const record = all.find(r => r.typeId === typeId);
    const raw = record === undefined ? null : valueOn(record, day);

    return raw === null ? null : parseClinicalValue(raw);
  };
  const value = bodyMassIndex(pick('weight'), pick('height'));

  return value === null ? null : formatClinicalNumber(value);
}

export function displayRecord(groups: readonly DynamicGroup[], record: DynamicRecord, day: string): RecordDisplay {
  const value = record.typeId === 'bmi' ? calculatedBmi(groups, day) : valueOn(record, day);

  return {
    status: value === null ? null : clinicalStatus({ ranges: record.ranges, value }),
    unit: record.unit,
    value,
  };
}

/** Histórico numérico do registro, do dia mais antigo ao mais novo, para o gráfico (IMC sai do peso e da altura de cada dia). */
export function recordSeries(groups: readonly DynamicGroup[], record: DynamicRecord): readonly MeasurePoint[] {
  const source =
    record.typeId === 'bmi' ? (groups.flatMap(g => g.records).find(r => r.typeId === 'weight') ?? record) : record;

  return Object.keys(source.values)
    .toSorted((a, b) => a.localeCompare(b))
    .flatMap(day => {
      const value = parseClinicalValue(displayRecord(groups, record, day).value ?? '');

      return value === null ? [] : [{ label: `${day.slice(8, 10)}/${day.slice(5, 7)}`, value }];
    });
}
