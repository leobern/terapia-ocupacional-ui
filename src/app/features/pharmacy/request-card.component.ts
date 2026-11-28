import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { UserAvatarComponent } from '../../shared/components/user-avatar/user-avatar.component';
import { PhIconComponent } from '../../shared/icons/ph-icon/ph-icon.component';
import { FormulaRequest } from './formulas.models';
import { requestTimeLabel } from './request-time';

/**
 * Card de pedido de inclusão de fórmula (Figma `card-farmacia`, 4894:22471): avatar e nome de quem pediu com "Especialidade ·
 * quando", a etiqueta "Inclusão" e a fórmula pedida, com a seta de abrir centralizada à direita. Altura pelo conteúdo (sem
 * reservar linhas). O card inteiro abre o detalhe.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PhIconComponent, UserAvatarComponent],
  selector: 'app-request-card',
  styleUrl: './request-card.component.scss',
  templateUrl: './request-card.component.html',
})
export class RequestCardComponent {
  readonly request = input.required<FormulaRequest>();
  readonly opened = output();

  protected readonly meta = computed(
    () => `${this.request().authorSpecialty ?? 'Não informada'} · ${requestTimeLabel(this.request().createdAt)}`,
  );
}
