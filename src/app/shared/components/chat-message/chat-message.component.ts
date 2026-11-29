import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { IconLogoComponent } from '../icon-logo/icon-logo.component';

/**
 * Mensagem da conversa com o assistente (Figma `v2/ChatMessage`, Thiago 2026-11-29). `user` = balão `primary` à
 * direita (Inter 14); `assistant` = logo de 24 + rótulo "Assistente" e o texto em Lora 16. O conteúdo é projetado.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconLogoComponent],
  selector: 'app-chat-message',
  styleUrl: './chat-message.component.scss',
  templateUrl: './chat-message.component.html',
})
export class ChatMessageComponent {
  readonly role = input<'assistant' | 'user'>('assistant');
}
