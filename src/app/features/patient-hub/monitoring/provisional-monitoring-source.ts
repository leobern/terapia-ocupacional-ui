import { inject, Injectable } from '@angular/core';

import { NOW } from '../../home/professional-profile';
import { ParameterEntry } from '../daily-record/daily-record.models';
import { Device, DeviceAssessment, NewDeviceAssessment, NewSignalRecord, SignalRecord } from './monitoring.models';
import { Monitoring, MonitoringSource } from './monitoring-source';

const key = (patientId: string): string => `conductia:monitoring:v1:${patientId}`;
const AUTHOR = 'Almira Exemplo';
const EMPTY: Monitoring = { assessments: [], devices: [], exams: [], records: [] };

/** Exemplos FICTÍCIOS do paciente `p1`, relativos a hoje, só para teste. */
function seed(today: Date): Monitoring {
  const at = (ago: number, hour: number): string =>
    new Date(today.getFullYear(), today.getMonth(), today.getDate() - ago, hour).toISOString();
  let sequence = 0;
  const record = (signalId: string, ago: number, hour: number, value?: number): SignalRecord => ({
    at: at(ago, hour),
    author: AUTHOR,
    id: `seed-${++sequence}`,
    signalId,
    value,
  });
  // Valores de anteontem, ontem e hoje (resíduo de hoje ainda não registrado).
  const daily: readonly (readonly [string, readonly number[]])[] = [
    ['infusion', [1030, 880, 460]],
    ['residue', [80, 150]],
    ['diuresis', [1200, 1100, 600]],
    ['diarrhea', [0, 1, 3]],
    ['vomit', [0, 1, 2]],
    ['interruption', [0, 1, 2]],
  ];
  const records: SignalRecord[] = [];

  for (const [signalId, values] of daily) {
    values.forEach((value, index) => records.push(record(signalId, 2 - index, 8, value)));
  }
  [110, 140, 120, 180, 132, 210].forEach((value, index) =>
    records.push(record('glycemia', 2 - Math.floor(index / 2), index % 2 === 0 ? 6 : 8, value)),
  );
  records.push(record('abdominal-distension', 0, 8));

  const devices: readonly Device[] = [
    { id: 'sne', insertedAt: at(20, 10), kind: 'SNE', sites: ['Narina direita', 'Narina esquerda'] },
    { id: 'gtt', insertedAt: at(5, 10), kind: 'GTT', sites: ['Estoma'] },
  ];
  const assessment = (deviceId: string, site: string, ago: number, grade: number): DeviceAssessment => ({
    at: at(ago, 8),
    author: AUTHOR,
    deviceId,
    findings: { fixation: 'Adequado', function: 'Adequado', integrity: 'Adequado', position: 'Adequado' },
    grade,
    id: `seed-${++sequence}`,
    site,
  });
  const exam = (name: string, unit: string, ago: number, value: number): ParameterEntry => ({
    at: at(ago, 7),
    author: AUTHOR,
    id: `seed-${++sequence}`,
    parameterId: `custom:${name.toLowerCase()}`,
    parameterLabel: name,
    unit,
    value,
  });

  return {
    assessments: [
      assessment('sne', 'Narina direita', 2, 0),
      assessment('sne', 'Narina direita', 1, 1),
      assessment('sne', 'Narina direita', 0, 2),
      assessment('gtt', 'Estoma', 1, 0),
    ],
    devices,
    exams: [
      exam('Fósforo', 'mg/dL', 2, 3.1),
      exam('Fósforo', 'mg/dL', 0, 2.2),
      exam('Potássio', 'mEq/L', 2, 4),
      exam('Potássio', 'mEq/L', 0, 3.6),
      exam('Albumina', 'g/dL', 4, 2.8),
    ],
    records,
  };
}

/** Provisório: guarda no `localStorage`; só o `p1` começa com exemplos. */
@Injectable()
export class ProvisionalMonitoringSource extends MonitoringSource {
  private readonly now = inject(NOW);

  load(patientId: string): Promise<Monitoring> {
    const raw = localStorage.getItem(key(patientId));

    if (raw !== null) {
      return Promise.resolve(JSON.parse(raw) as Monitoring);
    }

    return Promise.resolve(patientId === 'p1' ? seed(this.now()) : EMPTY);
  }

  async record(patientId: string, records: readonly NewSignalRecord[]): Promise<void> {
    const current = await this.load(patientId);
    const created = records.map((r, i) => ({ ...r, id: `r-${current.records.length + i}` }));

    this.store(patientId, { ...current, records: [...current.records, ...created] });
  }

  async assess(patientId: string, assessment: NewDeviceAssessment): Promise<void> {
    const current = await this.load(patientId);
    const created = { ...assessment, id: `a-${current.assessments.length}` };

    this.store(patientId, { ...current, assessments: [...current.assessments, created] });
  }

  private store(patientId: string, monitoring: Monitoring): void {
    localStorage.setItem(key(patientId), JSON.stringify(monitoring));
  }
}
