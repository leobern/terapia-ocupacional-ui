import { ParameterEntry } from '../daily-record/daily-record.models';
import { Device, DeviceAssessment, NewDeviceAssessment, NewSignalRecord, SignalRecord } from './monitoring.models';

export interface Monitoring {
  readonly records: readonly SignalRecord[];
  readonly devices: readonly Device[];
  readonly assessments: readonly DeviceAssessment[];
  /** Exames de exemplo; os lançados pela equipe vêm do Registro diário. */
  readonly exams: readonly ParameterEntry[];
}

/** Porta de tolerância, dispositivos e exames do paciente. Ainda sem contrato de API. */
export abstract class MonitoringSource {
  abstract load(patientId: string): Promise<Monitoring>;
  abstract record(patientId: string, records: readonly NewSignalRecord[]): Promise<void>;
  abstract assess(patientId: string, assessment: NewDeviceAssessment): Promise<void>;
}
