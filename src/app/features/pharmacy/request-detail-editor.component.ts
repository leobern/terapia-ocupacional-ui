import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, signal } from '@angular/core';

import { UserAvatarComponent } from '../../shared/components/user-avatar/user-avatar.component';
import { AiAssistantService } from '../../shared/services/ai-assistant.service';
import {
  AssistantEditorController,
  type EditorAction,
} from '../../shared/services/assistant-editor-controller.service';
import { FormulaRequest } from './formulas.models';
import { requestTimeLabel } from './request-time';

/**
 * Detalhe de um pedido de inclusão (Figma Farmácia · Desktop · 3, card de pedido): quem pediu, quando e o que foi pedido.
 * Abre no painel conversacional; as decisões "Incluir fórmula" e "Não incluir" são chips acima do campo de mensagem
 * (gestor e administrador). A decisão não cadastra a fórmula: o cadastro no catálogo segue
 * manual (FR-009).
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [UserAvatarComponent],
  selector: 'app-request-detail-editor',
  styleUrl: './request-detail-editor.component.scss',
  templateUrl: './request-detail-editor.component.html',
})
export class RequestDetailEditorComponent {
  readonly request = input.required<FormulaRequest>();
  readonly hospitalName = input('');
  /** Falso (ex.: sem conexão) desabilita as decisões. */
  readonly canDecide = input(true);
  /** Grava a decisão; rejeita se falhar (o painel mostra o erro e continua aberto). */
  readonly decide = input.required<(request: FormulaRequest, include: boolean) => Promise<void>>();

  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly sent = computed(() => requestTimeLabel(this.request().createdAt));

  private readonly assistant = inject(AiAssistantService);
  private readonly actions = computed<readonly EditorAction[]>(() =>
    this.canDecide() && !this.busy()
      ? [
          { id: 'include', label: 'Incluir fórmula', primary: true },
          { id: 'skip', label: 'Não incluir' },
        ]
      : [],
  );

  constructor() {
    const detach = inject(AssistantEditorController).attach({
      actions: this.actions,
      placeholder: 'Escreva a sua mensagem',
      run: id => void this.choose(id === 'include'),
    });

    inject(DestroyRef).onDestroy(detach);
  }

  private async choose(include: boolean): Promise<void> {
    if (this.busy()) {
      return;
    }
    this.error.set(null);
    this.busy.set(true);
    try {
      await this.decide()(this.request(), include);
      this.assistant.closePanel();
    } catch {
      this.error.set('Não foi possível registrar a decisão. Tente novamente.');
    } finally {
      this.busy.set(false);
    }
  }
}
