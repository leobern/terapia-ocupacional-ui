import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';

import { ButtonComponent } from '../../shared/components/button/button.component';
import { UserAvatarComponent } from '../../shared/components/user-avatar/user-avatar.component';
import { AiAssistantService } from '../../shared/services/ai-assistant.service';
import { ViewportBreakpointService } from '../../shared/services/viewport-breakpoint.service';
import { FormulaRequest } from './formulas.models';
import { requestTimeLabel } from './request-time';

/**
 * Detalhe de um pedido de inclusão (Figma Farmácia · Desktop · 3, card de pedido): quem pediu, quando e o que foi pedido.
 * É uma VISUALIZAÇÃO no painel lateral do padrão de Atalhos (`openDetails`); as decisões "Incluir fórmula" e "Não incluir"
 * ficam no fim do conteúdo (gestor e administrador). A decisão não cadastra a fórmula: o cadastro no catálogo segue
 * manual (FR-009).
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ButtonComponent, UserAvatarComponent],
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

  protected readonly viewport = inject(ViewportBreakpointService);

  private readonly assistant = inject(AiAssistantService);

  protected async choose(include: boolean): Promise<void> {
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
