import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';

import { AiAssistantService } from '../../services/ai-assistant.service';

/**
 * Título "Atalhos" no cabeçalho do painel, na posição do logo (a IA não conversa na visão de atalhos). Projetado no
 * cabeçalho do bottom sheet / drawer, que só o exibe quando o logo está escondido.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-assistant-heading',
  styleUrl: './assistant-heading.component.scss',
  templateUrl: './assistant-heading.component.html',
})
export class AssistantHeadingComponent {
  protected readonly assistant = inject(AiAssistantService);

  /**
   * "Atalhos" (ou o título da visualização aberta) no lugar do logo: a IA não conversa nessas visões. Os cadastros têm o
   * logo da IA e o título digitado.
   */
  protected readonly title = computed(() => {
    const view = this.assistant.view();

    if (view === 'details') {
      return this.assistant.activeAction()?.editor?.title ?? this.assistant.activeAction()?.label ?? '';
    }

    return view === 'shortcuts' ? 'Atalhos' : '';
  });
}
