import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ChatMessageComponent } from './chat-message.component';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ChatMessageComponent],
  template: `
    <app-chat-message role="user">Diben</app-chat-message>
    <app-chat-message>Encontrei 1 fórmula.</app-chat-message>
  `,
})
class HostComponent {}

describe('ChatMessageComponent', () => {
  it('usuário = balão; assistente = logo, rótulo e texto', () => {
    const fixture = TestBed.createComponent(HostComponent);

    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;

    expect(root.querySelector('.chat-message--user .chat-message__bubble')?.textContent).toContain('Diben');
    expect(root.querySelector('.chat-message--assistant .chat-message__head')?.textContent).toContain('Assistente');
    expect(root.querySelector('.chat-message--assistant app-icon-logo')).not.toBeNull();
    expect(root.querySelector('.chat-message__text')?.textContent).toContain('Encontrei 1 fórmula.');
  });
});
