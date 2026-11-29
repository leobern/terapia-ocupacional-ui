import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import { PhIconComponent } from '../../icons/ph-icon/ph-icon.component';

/**
 * Card de estado vazio das seções da tela do Paciente (Thiago, 2026-11-25): sem botão de editar no título nem campos
 * abertos; só uma legenda convidando a cadastrar ("Toque aqui e insira o diagnóstico"). Tocar abre o cadastro.
 * Com `illustration` mostra uma ilustração acima do texto; com `fill` ocupa a altura que sobrar na coluna.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.empty-card--fill]': 'fill()' },
  imports: [PhIconComponent],
  selector: 'app-empty-card',
  styleUrl: './empty-card.component.scss',
  template: `
    <button
      type="button"
      class="empty-card"
      [class.empty-card--art]="illustration() !== null"
      [disabled]="disabled()"
      (click)="activate.emit()"
    >
      @if (illustration() === 'clinical') {
        <svg class="empty-card__art" viewBox="0 0 160 140" aria-hidden="true" focusable="false">
          <circle class="art-bg" cx="80" cy="72" r="62" />
          <rect class="art-board" x="46" y="22" width="68" height="92" rx="10" />
          <rect class="art-clip" x="64" y="14" width="32" height="14" rx="6" />
          <polyline class="art-pulse" points="56,62 68,62 74,48 82,80 89,58 94,62 104,62" />
          <line class="art-line" x1="56" y1="88" x2="104" y2="88" />
          <line class="art-line" x1="56" y1="98" x2="90" y2="98" />
          <circle class="art-plus-bg" cx="116" cy="104" r="16" />
          <path class="art-plus" d="M116 96v16M108 104h16" />
        </svg>
      } @else {
        <ph-icon name="plus" [size]="24" />
      }
      <span class="empty-card__text">{{ text() }}</span>
    </button>
  `,
})
export class EmptyCardComponent {
  readonly text = input.required<string>();
  /** Somente leitura (data anterior): o card só informa que não há registro. */
  readonly disabled = input(false);
  /** Ilustração acima do texto (ex.: `clinical` para quem ainda não tem avaliação). */
  readonly illustration = input<'clinical' | null>(null);
  /** Ocupa toda a altura disponível da coluna (acompanha a altura dos cards ao lado). */
  readonly fill = input(false);
  readonly activate = output();
}
