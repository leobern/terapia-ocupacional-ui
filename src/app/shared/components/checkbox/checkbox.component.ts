import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import { PhIconComponent } from '../../icons/ph-icon/ph-icon.component';

/**
 * Caixa de seleção (Figma `v2/Checkbox`, 4904:24266): 24×24, raio 8. Marcada = fundo `primary` com o ✓ branco de 20;
 * desmarcada = `surface` com borda de 2px `primary`. Use para escolher vários itens numa lista de resultados (ex.: as
 * fórmulas encontradas). O consumidor decide o novo valor em `toggled` e o devolve em `checked`.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PhIconComponent],
  selector: 'app-checkbox',
  styleUrl: './checkbox.component.scss',
  templateUrl: './checkbox.component.html',
})
export class CheckboxComponent {
  readonly checked = input(false);
  readonly disabled = input(false);
  /** Nome do item que a caixa marca (ex.: "Fresubin Soya Fibre"). */
  readonly ariaLabel = input.required<string>();
  /** Novo valor pedido pelo clique. */
  readonly toggled = output<boolean>();

  protected onClick(event: Event): void {
    event.stopPropagation();
    this.toggled.emit(!this.checked());
  }
}
