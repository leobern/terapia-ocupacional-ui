import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { PhIconComponent } from '../../icons/ph-icon/ph-icon.component';

/** O que decide a ordem e a cor de um chip de ação. */
export interface TipActionLike {
  readonly finish?: boolean;
  readonly primary?: boolean;
}

/**
 * Põe o chip de finalizar cadastro por último (Thiago, 2026-12-07: "✓ Salvar paciente" é sempre o último da linha de
 * atalhos, na extrema direita). Mantém a ordem relativa dos demais.
 */
export function finishLast<T extends TipActionLike>(actions: readonly T[]): readonly T[] {
  return [...actions.filter(action => !action.finish), ...actions.filter(action => action.finish)];
}

/**
 * Limita as opções comuns a `max` chips e nunca corta os que encaminham o usuário: o azul sólido (pular/finalizar as perguntas
 * opcionais) e o verde (salvar) sempre aparecem; só as opções comuns perdem lugar. Ordem final: opções, azul, verde.
 */
export function capShortcuts<T extends TipActionLike>(actions: readonly T[], max: number): readonly T[] {
  const plainOnes = actions.filter(action => !action.finish && !action.primary).slice(0, max);
  const blue = actions.filter(action => action.primary && !action.finish);

  return [...plainOnes, ...blue, ...actions.filter(action => action.finish)];
}

/**
 * Chip de atalho/sugestão (Figma `v2/Chip`, "tip"): contorno secundário de 1,5px, raio 12, texto Medium 14.
 * Largura pelo conteúdo; quando passa da largura disponível o texto quebra em várias linhas.
 * Todo atalho da plataforma (ações da tela, perguntas rápidas, sugestões da IA) usa este componente.
 * O clique é do host: `<app-tip label="..." (click)="..." />`.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.tip-host--finish]': 'finish()' },
  imports: [PhIconComponent],
  selector: 'app-tip',
  styleUrl: './tip.component.scss',
  template: `<button
    type="button"
    class="tip"
    [class.tip--primary]="primary() && !finish()"
    [class.tip--finish]="finish()"
    [disabled]="disabled()"
  >
    @if (finish()) {
      <ph-icon class="tip__icon" name="check" weight="bold" [size]="16" />
    }
    {{ label() }}
  </button>`,
})
export class TipComponent {
  readonly label = input.required<string>();
  readonly disabled = input(false);
  /** Chip de ação principal que não finaliza cadastro (ex.: "Buscar fórmulas"): preenchido com a cor primária. */
  readonly primary = input(false);
  /**
   * Chip de finalizar cadastro (Thiago, 2026-12-07): verde sólido (`comm-success`, texto `fixed/on-data-tag`) com ✓,
   * rótulo verbo + objeto ("Salvar paciente") e empurrado para a extrema direita da linha. É o único botão verde.
   */
  readonly finish = input(false);
}
