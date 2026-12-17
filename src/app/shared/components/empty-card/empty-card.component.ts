import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import { PhIconComponent } from '../../icons/ph-icon/ph-icon.component';
import { DashedFrameComponent } from '../dashed-frame/dashed-frame.component';

/**
 * Card de estado vazio das seções da tela do Paciente (Thiago, 2026-11-25): sem botão de editar no título nem campos
 * abertos; só uma legenda convidando a cadastrar ("Toque aqui e insira o diagnóstico"). Tocar abre o cadastro.
 * Todos os vazios têm o mesmo desenho: ícone de mais e a legenda (Thiago, 2026-12-07; sem ilustrações por ora).
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DashedFrameComponent, PhIconComponent],
  selector: 'app-empty-card',
  styleUrl: './empty-card.component.scss',
  template: `
    <button type="button" class="empty-card" [disabled]="disabled()" (click)="activate.emit()">
      @if (!disabled()) {
        <app-dashed-frame [radius]="24" />
      }
      <ph-icon name="plus" [size]="24" />
      <span class="empty-card__text">{{ text() }}</span>
    </button>
  `,
})
export class EmptyCardComponent {
  readonly text = input.required<string>();
  /** Somente leitura (data anterior): o card só informa que não há registro. */
  readonly disabled = input(false);
  readonly activate = output();
}
