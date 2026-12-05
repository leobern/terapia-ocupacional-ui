import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';

import { FieldCardComponent } from '../../../shared/components/field-card/field-card.component';
import { AiAssistantService } from '../../../shared/services/ai-assistant.service';
import {
  AssistantEditorController,
  type EditorAction,
} from '../../../shared/services/assistant-editor-controller.service';
import { ConnectivityService } from '../../../shared/services/connectivity.service';
import { NOW, ProfessionalProfileReader } from '../../home/professional-profile';
import { Device, DEVICE_FIELDS, DEVICE_OPTIONS, GRADES, SKIN_FIELDS } from './monitoring.models';
import { MONITORING_OFFLINE_HINT, MONITORING_SAVE_FAILED_HINT } from './monitoring-record-editor.component';
import { MonitoringSource } from './monitoring-source';

export const SKIN_STATES = ['Pele íntegra', 'Com alteração'] as const;
export const ASSESSMENT_INCOMPLETE_HINT = 'Informe o local, o estado da pele e, se houver alteração, a classificação.';

/**
 * Avaliação do dispositivo (SNE ou GTT): "Pele íntegra" encerra a pele; com alteração, abrem os campos e a
 * classificação, escolhida pelo profissional.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FieldCardComponent],
  selector: 'app-device-assessment-editor',
  styleUrl: './monitoring-editor.scss',
  templateUrl: './device-assessment-editor.component.html',
})
export class DeviceAssessmentEditorComponent {
  readonly patientId = input.required<string>();
  readonly device = input.required<Device>();
  readonly saved = input<() => void>(() => undefined);

  protected readonly states = SKIN_STATES;
  protected readonly skinFields = SKIN_FIELDS;
  protected readonly deviceFields = DEVICE_FIELDS;
  protected readonly deviceOptions = DEVICE_OPTIONS;
  protected readonly values = signal<Readonly<Record<string, string>>>({});
  protected readonly hint = signal<string | null>(null);
  protected readonly altered = computed(() => this.values()['skin'] === SKIN_STATES[1]);
  /** Com alteração, o grau vai de 1 a 4 (o 0 é a pele íntegra). */
  protected readonly grades = computed(() => GRADES[this.device().kind].slice(1));
  private readonly busy = signal(false);

  private readonly source = inject(MonitoringSource);
  private readonly assistant = inject(AiAssistantService);
  private readonly editor = inject(AssistantEditorController);
  private readonly connectivity = inject(ConnectivityService);
  private readonly professional = inject(ProfessionalProfileReader);
  private readonly now = inject(NOW);

  constructor() {
    effect(onCleanup => {
      const actions = computed<readonly EditorAction[]>(() =>
        Object.values(this.values()).some(v => v !== '') ? [{ id: 'save', label: 'Salvar' }] : [],
      );

      onCleanup(this.editor.attach({ actions, placeholder: 'Escreva a sua mensagem', run: () => void this.save() }));
    });
  }

  protected valueOf(id: string): string {
    return this.values()[id] ?? '';
  }

  protected edit(id: string, value: string): void {
    this.values.update(v => ({ ...v, [id]: value }));
    this.hint.set(null);
  }

  protected async save(): Promise<void> {
    if (this.busy()) {
      return;
    }
    const { kind, sites } = this.device();
    const site = sites.length === 1 ? sites[0] : this.valueOf('site');
    const grade = this.altered() ? GRADES[kind].indexOf(this.valueOf('grade')) : 0;

    if (site === '' || this.valueOf('skin') === '' || grade < 0) {
      this.hint.set(ASSESSMENT_INCOMPLETE_HINT);

      return;
    }
    if (!this.connectivity.online()) {
      this.hint.set(MONITORING_OFFLINE_HINT);

      return;
    }
    const ids: readonly string[] = [...(this.altered() ? SKIN_FIELDS : []), ...DEVICE_FIELDS].map(f => f.id);
    const findings = Object.fromEntries(ids.filter(id => this.valueOf(id) !== '').map(id => [id, this.valueOf(id)]));

    this.busy.set(true);
    try {
      await this.source.assess(this.patientId(), {
        at: this.now().toISOString(),
        author: this.professional.read().name,
        deviceId: this.device().id,
        findings,
        grade,
        note: this.valueOf('note').trim() || undefined,
        site,
      });
      this.saved()();
      this.assistant.closePanel();
    } catch {
      this.hint.set(MONITORING_SAVE_FAILED_HINT);
    } finally {
      this.busy.set(false);
    }
  }
}
