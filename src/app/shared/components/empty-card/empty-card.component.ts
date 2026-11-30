import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import { PhIconComponent } from '../../icons/ph-icon/ph-icon.component';

/** Ilustração do estado vazio: uma por seção da tela do Paciente. */
export type EmptyIllustration = 'clinical' | 'evolution' | 'prescription' | 'targets';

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
      } @else if (illustration() === 'targets') {
        <svg class="empty-card__art" viewBox="0 0 160 140" aria-hidden="true" focusable="false">
          <circle class="art-bg" cx="80" cy="72" r="62" />
          <circle class="art-board" cx="80" cy="70" r="40" />
          <circle class="art-ring" cx="80" cy="70" r="26" />
          <circle class="art-dot" cx="80" cy="70" r="10" />
          <path class="art-pulse" d="M80 70 L118 32" />
          <path class="art-pulse" d="M104 30 L120 30 L120 46" />
          <circle class="art-plus-bg" cx="118" cy="108" r="16" />
          <path class="art-plus" d="M118 100v16M110 108h16" />
        </svg>
      } @else if (illustration() === 'prescription') {
        <svg class="empty-card__art" viewBox="0 0 160 140" aria-hidden="true" focusable="false">
          <circle class="art-bg" cx="80" cy="72" r="62" />
          <rect class="art-clip" x="58" y="26" width="44" height="16" rx="6" />
          <rect class="art-board" x="52" y="40" width="56" height="74" rx="12" />
          <rect class="art-line-fill" x="62" y="62" width="36" height="30" rx="6" />
          <path class="art-plus" d="M80 68v18M71 77h18" />
          <circle class="art-plus-bg" cx="118" cy="108" r="16" />
          <path class="art-plus art-plus--light" d="M118 100v16M110 108h16" />
        </svg>
      } @else if (illustration() === 'evolution') {
        <!-- Folha e "+" centrados juntos no círculo (Thiago, 2026-11-29). -->
        <svg class="empty-card__art" viewBox="0 0 160 140" aria-hidden="true" focusable="false">
          <circle class="art-bg" cx="80" cy="72" r="62" />
          <rect class="art-board" x="41" y="24" width="64" height="88" rx="10" />
          <line class="art-line" x1="53" y1="46" x2="93" y2="46" />
          <line class="art-line" x1="53" y1="60" x2="93" y2="60" />
          <line class="art-line" x1="53" y1="74" x2="79" y2="74" />
          <circle class="art-plus-bg" cx="105" cy="106" r="14" />
          <path class="art-plus art-plus--light" d="M105 99v14M98 106h14" />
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
  readonly illustration = input<EmptyIllustration | null>(null);
  /** Ocupa toda a altura disponível da coluna (acompanha a altura dos cards ao lado). */
  readonly fill = input(false);
  readonly activate = output();
}
