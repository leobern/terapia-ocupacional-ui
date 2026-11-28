import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import { type StateKind } from '../../../../shared/components/state-message/state-kind';
import { StateMessageComponent } from '../../../../shared/components/state-message/state-message.component';

/**
 * Erro de tela da Home (FR-013, FR-014), exibido no lugar do seletor de hospital e da grade de cards quando o
 * carregamento inicial falha e não há dados em cache. Usa o estado de tela do sistema (`app-state-message`); o tipo
 * vem do status da falha (sem acesso, sem conexão ou erro ao carregar).
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [StateMessageComponent],
  selector: 'app-home-error',
  template: `<app-state-message layout="page" subject="os dados" [kind]="kind()" (action)="retry.emit()" />`,
})
export class HomeErrorComponent {
  readonly kind = input<StateKind>('error');
  readonly retry = output();
}
