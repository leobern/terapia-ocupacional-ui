import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, viewChild } from '@angular/core';

import { AiAssistantService } from '../../../shared/services/ai-assistant.service';
import {
  AssistantEditorController,
  type EditorAction,
} from '../../../shared/services/assistant-editor-controller.service';
import { ConnectivityService } from '../../../shared/services/connectivity.service';
import { NOW, ProfessionalProfileReader } from '../../home/professional-profile';
import { TargetsEditorComponent } from '../plan/targets-editor.component';

export const NR_OFFLINE_HINT = 'Conexão necessária para alterar a meta.';
export const NR_TARGETS_SAVE_FAILED_HINT =
  'Não foi possível salvar a meta. A meta anterior foi mantida; tente novamente.';
export const NR_TARGETS_NOTHING_HINT = 'Nada a salvar: altere o peso ou as metas.';

/**
 * Meta nutricional no painel lateral conversacional (Thiago, 2026-12-07): um só formulário no padrão dos cadastros, com o
 * peso (só se a Avaliação clínica não tiver), a meta calórica e a meta proteica. A via de nutrição fica na Avaliação
 * clínica. O atalho verde de salvar só aparece depois que um campo é inserido ou editado. A prescrição ativa fica no próprio formulário dela. Exclusivo do médico.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TargetsEditorComponent],
  selector: 'app-nutrition-review-editor',
  styleUrl: './nutrition-review-editor.component.scss',
  templateUrl: './nutrition-review-editor.component.html',
})
export class NutritionReviewEditorComponent {
  readonly patientId = input.required<string>();
  /** Cadastro novo (sem meta ainda): abre já no ajuste da meta, sem o texto de revisão. */
  readonly creating = input(false);
  /** Chamado depois de gravar a meta (o Hub recalcula a adequação). */
  readonly targetsSaved = input<() => void>(() => undefined);

  protected readonly online = inject(ConnectivityService).online;
  protected readonly busy = signal(false);
  protected readonly hint = signal<string | null>(null);
  protected readonly offlineHint = NR_OFFLINE_HINT;
  /** O usuário inseriu ou editou algum campo: antes disso o atalho de salvar não aparece. */
  protected readonly touched = signal(false);

  private readonly targetsEditor = viewChild(TargetsEditorComponent);
  private readonly editor = inject(AssistantEditorController);
  private readonly assistant = inject(AiAssistantService);
  private readonly profile = inject(ProfessionalProfileReader);
  private readonly now = inject(NOW);
  /** Há meta ou peso novo, sem erro: o atalho de salvar aparece. */
  private readonly canSave = computed(() => {
    const pending = this.targetsEditor()?.pending();

    return (
      this.touched() &&
      pending !== undefined &&
      pending.error === null &&
      (pending.reference !== null || pending.targets !== null)
    );
  });
  constructor() {
    effect(onCleanup => {
      const actions = computed<readonly EditorAction[]>(() =>
        this.canSave() ? [{ finish: true, id: 'save', label: 'Salvar metas' }] : [],
      );

      onCleanup(
        this.editor.attach({
          actions,
          placeholder: 'Escreva a sua mensagem',
          run: (): void => void this.saveTargets(),
        }),
      );
    });
  }

  protected markTouched(): void {
    this.touched.set(true);
  }

  /** Grava a meta pelo mesmo mecanismo do Plano de Intervenção (autor e data/hora na trilha da FT-004-6). */
  protected async saveTargets(): Promise<void> {
    const editor = this.targetsEditor();

    if (editor === undefined || this.busy()) {
      return;
    }
    if (!this.online()) {
      this.hint.set(NR_OFFLINE_HINT);

      return;
    }
    const pending = editor.pending();

    if (!this.canSave()) {
      this.hint.set(pending.error ?? NR_TARGETS_NOTHING_HINT);

      return;
    }
    this.busy.set(true);
    this.hint.set(null);
    try {
      await editor.commit(
        { at: this.now().toISOString(), author: this.profile.read().name, patientId: this.patientId() },
        pending,
      );
      this.targetsSaved()();
      this.assistant.closePanel();
    } catch {
      this.hint.set(NR_TARGETS_SAVE_FAILED_HINT);
    } finally {
      this.busy.set(false);
    }
  }
}
