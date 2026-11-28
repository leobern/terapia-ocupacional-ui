import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

/**
 * Liga/desliga de efeito imediato (Figma `v2/Switch`, 44×24): ligado em azul (`secondary`), desligado em cinza
 * (`state/disabled-2`). Use quando a escolha vale na hora, sem botão de salvar (ex.: "Padronizar" na Farmácia). O
 * consumidor decide o novo valor em `toggled` e passa de volta em `checked` (assim pode desfazer se a gravação falhar).
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-switch',
  styleUrl: './switch.component.scss',
  templateUrl: './switch.component.html',
})
export class SwitchComponent {
  readonly checked = input(false);
  readonly disabled = input(false);
  /** Nome de quem o switch liga ou desliga (ex.: "Padronizar Dianutri"). */
  readonly ariaLabel = input.required<string>();
  /** Novo valor pedido pelo clique. */
  readonly toggled = output<boolean>();

  protected onClick(event: Event): void {
    // A linha da tabela abre o detalhe ao clicar; o switch só liga ou desliga.
    event.stopPropagation();
    this.toggled.emit(!this.checked());
  }
}
