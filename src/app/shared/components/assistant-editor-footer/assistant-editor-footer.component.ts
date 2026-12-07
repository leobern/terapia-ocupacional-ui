import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';

import { AssistantEditorController, type EditorAction } from '../../services/assistant-editor-controller.service';
import { InputChatComponent, type InputChatMode } from '../input-chat/input-chat.component';
import { finishLast, TipComponent } from '../tip/tip.component';

const MESSAGE_CTA_ID = 'message-cta';

/**
 * Rodapé do painel quando um editor está aberto (Figma 4775:26535): as ações do editor como chips ("Adicionar novo
 * item", "Salvar") logo acima do campo de mensagem/áudio.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [InputChatComponent, TipComponent],
  selector: 'app-assistant-editor-footer',
  styleUrl: './assistant-editor-footer.component.scss',
  templateUrl: './assistant-editor-footer.component.html',
})
export class AssistantEditorFooterComponent {
  protected readonly controller = inject(AssistantEditorController);
  protected readonly value = signal('');
  protected readonly mode = signal<InputChatMode>('text');

  /** Chips do editor; com texto no campo de mensagem, o CTA da ação toma o lugar deles. */
  protected readonly actions = computed<readonly EditorAction[]>(() => {
    const editor = this.controller.active();

    if (editor?.messageCta && this.value().trim()) {
      return [{ id: MESSAGE_CTA_ID, label: editor.messageCta, primary: true }];
    }

    return finishLast(editor?.actions() ?? []);
  });
  protected readonly placeholder = computed(() => this.controller.active()?.placeholder ?? 'Escreva a sua mensagem');

  protected onAction(id: string): void {
    if (id === MESSAGE_CTA_ID) {
      this.onSend(this.value());
    } else {
      this.controller.run(id);
    }
  }

  protected onSend(text = ''): void {
    if (this.controller.message(text)) {
      this.value.set('');
    }
    this.mode.set('text');
  }
}
