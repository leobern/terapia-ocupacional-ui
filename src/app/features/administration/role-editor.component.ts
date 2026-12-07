import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';

import { AiAssistantService } from '../../shared/services/ai-assistant.service';
import {
  AssistantEditorController,
  type EditorAction,
} from '../../shared/services/assistant-editor-controller.service';
import { actionErrorText, ROLE_LABELS, UserRole } from './administration.models';
import { AdministrationApi } from './administration-api';

/**
 * Mudar o papel da pessoa no painel lateral conversacional (Thiago, 2026-11-28): o papel define o que ela vê e faz no
 * sistema. "Salvar" é o chip principal acima do campo de mensagem.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-role-editor',
  styleUrl: './role-editor.component.scss',
  templateUrl: './role-editor.component.html',
})
export class RoleEditorComponent {
  readonly personId = input.required<number>();
  readonly currentRole = input.required<UserRole>();
  /** Chamado depois de salvar, para a tela recarregar. */
  readonly changed = input<(() => void) | null>(null);

  protected readonly roleLabels = ROLE_LABELS;
  protected readonly roleKeys = Object.keys(ROLE_LABELS) as UserRole[];
  protected readonly role = signal<UserRole | null>(null);
  protected readonly error = signal<string | null>(null);

  private readonly api = inject(AdministrationApi);
  private readonly assistant = inject(AiAssistantService);
  private readonly editor = inject(AssistantEditorController);

  constructor() {
    effect(() => {
      if (this.role() === null) {
        this.role.set(this.currentRole());
      }
    });
    effect(onCleanup => {
      const actions = computed<readonly EditorAction[]>(() =>
        this.role() !== this.currentRole() ? [{ finish: true, id: 'save', label: 'Salvar papel' }] : [],
      );

      onCleanup(
        this.editor.attach({
          actions,
          placeholder: 'Escreva a sua mensagem',
          run: (): void => void this.save(),
        }),
      );
    });
  }

  protected async save(): Promise<void> {
    const role = this.role();

    if (role === null) {
      return;
    }
    this.error.set(null);
    try {
      await this.api.changeRole(this.personId(), role);
      this.changed()?.();
      this.assistant.closePanel();
    } catch (error) {
      this.error.set(actionErrorText(error));
    }
  }
}
