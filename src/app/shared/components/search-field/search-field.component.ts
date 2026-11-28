import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';

import { PhIconComponent } from '../../icons/ph-icon/ph-icon.component';

/**
 * Campo de busca do sistema (o da lista de Pacientes, Figma Pacientes · Desktop): pílula de 40px com borda e a lupa
 * dentro. No mobile ocupa a largura da linha; no desktop, 360px. Toda tela com busca usa este componente
 * (Thiago, 2026-11-28). O texto digitado sai por `[(value)]`.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PhIconComponent],
  selector: 'app-search-field',
  styleUrl: './search-field.component.scss',
  template: `
    <label class="search-field">
      <ph-icon name="magnifying-glass" [size]="20" />
      <input
        type="search"
        autocomplete="off"
        [placeholder]="placeholder()"
        [attr.aria-label]="ariaLabel() || placeholder()"
        [value]="value()"
        (input)="onInput($event)"
      />
    </label>
  `,
})
export class SearchFieldComponent {
  readonly placeholder = input.required<string>();
  readonly ariaLabel = input('');
  readonly value = model('');

  protected onInput(event: Event): void {
    this.value.set((event.target as HTMLInputElement).value);
  }
}
