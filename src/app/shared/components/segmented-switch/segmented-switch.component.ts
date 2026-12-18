import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

export interface SegmentedOption {
  readonly value: string;
  readonly label: string;
}

/**
 * Alternador de visão em pílula (Figma `Meus · Todos`, 5044:25621): fundo `surface-glass-2`, padding 4, a opção ativa em
 * `secondary` com texto `surface`. Use para trocar o recorte de uma lista na hora (Meus · Todos, Situação · Terapia).
 * O consumidor guarda o valor e o devolve em `value`.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-segmented-switch',
  styleUrl: './segmented-switch.component.scss',
  template: `<div class="segmented" role="group" [attr.aria-label]="ariaLabel()">
    @for (option of options(); track option.value) {
      <button
        type="button"
        class="segmented__option"
        [class.segmented__option--on]="option.value === value()"
        [attr.aria-pressed]="option.value === value()"
        (click)="valueChange.emit(option.value)"
      >
        {{ option.label }}
      </button>
    }
  </div>`,
})
export class SegmentedSwitchComponent {
  readonly options = input.required<readonly SegmentedOption[]>();
  readonly value = input.required<string>();
  /** Nome do grupo para leitor de tela (ex.: "Pacientes"). */
  readonly ariaLabel = input.required<string>();
  readonly valueChange = output<string>();
}
