import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';

import { SectionHeaderComponent } from '../../../shared/components/section-header/section-header.component';
import { PhIconComponent } from '../../../shared/icons/ph-icon/ph-icon.component';
import { NOW } from '../../home/professional-profile';
import { ClinicalAssessmentSource } from '../clinical-assessment/clinical-assessment-source';
import { dayKey, ParameterEntry, shortDate } from '../daily-record/daily-record.models';
import { DailyRecordSource } from '../daily-record/daily-record-source';
import {
  comparisonDays,
  Device,
  examRows,
  fromDailyEntries,
  NOT_RECORDED,
  signalRows,
  signalsForRoute,
  siteSummaries,
} from './monitoring.models';
import { Monitoring, MonitoringSource } from './monitoring-source';

export const MONITORING_LOAD_FAILED_HINT = 'Não foi possível carregar o acompanhamento. Tente novamente em instantes.';

const EMPTY: Monitoring = { assessments: [], devices: [], exams: [], records: [] };
const formatted = (v: number): string => v.toLocaleString('pt-BR', { maximumFractionDigits: 2 });

/**
 * Coluna de decisão do Hub (FT-004-7, em teste): tolerância e parâmetros dos últimos 3 dias, dispositivos e exames
 * recentes. Sem desenho no Figma; usa o design system e aguarda validação.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PhIconComponent, SectionHeaderComponent],
  selector: 'app-monitoring-panel',
  styleUrl: './monitoring-panel.component.scss',
  templateUrl: './monitoring-panel.component.html',
})
export class MonitoringPanelComponent {
  readonly patientId = input.required<string>();
  /** Dia escolhido na faixa de datas: o último dos três comparados. */
  readonly day = input.required<Date>();
  /** Muda quando um cadastro grava: tudo é lido de novo. */
  readonly refreshKey = input(0);
  readonly readOnly = input(false);

  readonly register = output();
  readonly assess = output<Device>();

  protected readonly notRecorded = NOT_RECORDED;
  protected readonly failedHint = MONITORING_LOAD_FAILED_HINT;
  protected readonly failed = signal(false);

  protected readonly headings = computed(() =>
    this.days().map(d => (dayKey(d) === dayKey(this.now()) ? 'Hoje' : shortDate(d.toISOString()))),
  );
  protected readonly rows = computed(() => signalRows(signalsForRoute(this.route()), this.records(), this.days()));
  /** Eventos graves nos três dias: texto e ícone, no topo. */
  protected readonly alerts = computed(() =>
    this.rows()
      .filter(r => r.signal.critical === true)
      .map(r => `${r.signal.label}: ${this.headings()[r.cells.findLastIndex(c => c !== NOT_RECORDED)]}`),
  );
  protected readonly devices = computed(() =>
    this.data().devices.map(device => ({
      device,
      last: this.lastAssessment(device.id),
      sites: siteSummaries(device, this.data().assessments, this.days()),
    })),
  );
  protected readonly exams = computed(() =>
    examRows([...this.data().exams, ...this.entries()], this.day()).map(e => ({
      date: shortDate(e.at),
      latest: formatted(e.latest),
      name: e.name,
      previous: e.previous === null ? NOT_RECORDED : formatted(e.previous),
      unit: e.unit,
    })),
  );

  private readonly data = signal<Monitoring>(EMPTY);
  private readonly entries = signal<readonly ParameterEntry[]>([]);
  private readonly route = signal('');
  private readonly source = inject(MonitoringSource);
  private readonly daily = inject(DailyRecordSource);
  private readonly clinical = inject(ClinicalAssessmentSource);
  private readonly now = inject(NOW);
  private token = 0;

  private readonly days = computed(() => comparisonDays(this.day()));
  private readonly records = computed(() => [...this.data().records, ...fromDailyEntries(this.entries())]);

  constructor() {
    effect(() => {
      const id = this.patientId();

      this.refreshKey();
      untracked(() => void this.load(id));
    });
  }

  private lastAssessment(deviceId: string): string {
    const limit = dayKey(this.day());
    const last = this.data()
      .assessments.filter(a => a.deviceId === deviceId && dayKey(new Date(a.at)) <= limit)
      .toSorted((a, b) => a.at.localeCompare(b.at))
      .at(-1);

    if (last === undefined) {
      return 'Sem avaliação';
    }
    const state = Object.values(last.findings).includes('Alterado') ? 'alterado' : 'adequado';

    return `Dispositivo ${state} · avaliado em ${shortDate(last.at)}`;
  }

  private async load(patientId: string): Promise<void> {
    const token = ++this.token;

    try {
      const [data, entries, clinical] = await Promise.all([
        this.source.load(patientId),
        this.daily.loadEntries(patientId),
        this.clinical.load(patientId),
      ]);

      if (token === this.token) {
        this.data.set(data);
        this.entries.set(entries);
        this.route.set(clinical.tnType);
        this.failed.set(false);
      }
    } catch {
      if (token === this.token) {
        this.failed.set(true);
      }
    }
  }
}
