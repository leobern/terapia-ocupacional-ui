import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';

import { FieldCardComponent } from '../../shared/components/field-card/field-card.component';
import { AiAssistantService } from '../../shared/services/ai-assistant.service';
import {
  AssistantEditorController,
  type EditorAction,
} from '../../shared/services/assistant-editor-controller.service';
import { AdminHospital } from './administration.models';
import { AdministrationApi } from './administration-api';

/**
 * Cadastrar/editar hospital (Figma Hospitais · Desktop · 2) no painel lateral conversacional (Thiago, 2026-11-28):
 * nome e endereço em cards; "Cadastrar hospital"/"Salvar" é o chip principal acima do campo de mensagem.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FieldCardComponent],
  selector: 'app-hospital-editor',
  styleUrl: './hospital-editor.component.scss',
  templateUrl: './hospital-editor.component.html',
})
export class HospitalEditorComponent {
  /** Hospital em edição; ausente = cadastro novo. */
  readonly hospital = input<AdminHospital | null>(null);
  /** Chamado depois de salvar, para a lista recarregar. */
  readonly saved = input<(() => void) | null>(null);

  protected readonly name = signal('');
  protected readonly address = signal('');
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  private readonly api = inject(AdministrationApi);
  private readonly assistant = inject(AiAssistantService);
  private readonly editor = inject(AssistantEditorController);
  private seeded = false;

  constructor() {
    effect(() => {
      const current = this.hospital();

      if (!this.seeded) {
        this.seeded = true;
        this.name.set(current?.nome ?? '');
        this.address.set(current?.endereco ?? '');
      }
    });
    effect(onCleanup => {
      const actions = computed<readonly EditorAction[]>(() => [
        { id: 'save', label: this.hospital() ? 'Salvar' : 'Cadastrar hospital', primary: true },
      ]);

      onCleanup(
        this.editor.attach({
          actions,
          placeholder: 'Escreva a sua mensagem',
          run: (): void => void this.save(),
        }),
      );
    });
  }

  protected onName(value: string): void {
    this.name.set(value);
    this.error.set(null);
  }

  protected onAddress(value: string): void {
    this.address.set(value);
  }

  protected async save(): Promise<void> {
    if (this.saving()) {
      return;
    }
    if (this.name().trim() === '') {
      this.error.set('Informe o nome do hospital.');

      return;
    }
    this.saving.set(true);
    this.error.set(null);
    try {
      const current = this.hospital();

      if (current) {
        await this.api.updateHospital(current.id, this.name().trim(), this.address().trim());
      } else {
        await this.api.createHospital(this.name().trim(), this.address().trim());
      }
      this.saved()?.();
      this.assistant.closePanel();
    } catch (error) {
      this.error.set(
        (error as { status?: number }).status === 409
          ? 'Já existe um hospital com este nome.'
          : 'Não foi possível salvar. Tente novamente.',
      );
    } finally {
      this.saving.set(false);
    }
  }
}
