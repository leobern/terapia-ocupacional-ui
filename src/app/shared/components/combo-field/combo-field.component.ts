import { ChangeDetectionStrategy, Component, computed, input, model, signal } from '@angular/core';

const plain = (text: string): string => text.normalize('NFD').replace(/[̀-ͯ]/gu, '').toLowerCase().trim();

/**
 * Campo de seleção com busca (Thiago, 2026-11-29): a pessoa digita e a lista filtra as opções que existem; o valor só
 * vale quando uma opção é escolhida (digitar de novo depois de escolher limpa o valor). Visual do `app-field-card`.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-combo-field',
  styleUrl: './combo-field.component.scss',
  template: `
    <div class="combo">
      <label class="combo__title" [for]="inputId()">{{ label() }}</label>
      <div class="combo__field" [class.combo__field--error]="error() !== ''">
        <input
          class="combo__input"
          type="text"
          role="combobox"
          autocomplete="off"
          aria-autocomplete="list"
          [id]="inputId()"
          [attr.aria-expanded]="open()"
          [attr.aria-controls]="inputId() + '-list'"
          [placeholder]="placeholder()"
          [value]="text()"
          (focus)="open.set(true)"
          (input)="type($event)"
          (keydown.escape)="open.set(false)"
        />
      </div>
      @if (open()) {
        <ul class="combo__list" role="listbox" [id]="inputId() + '-list'" [attr.aria-label]="label()">
          @for (option of visible(); track option) {
            <li role="option" [attr.aria-selected]="option === value()">
              <button type="button" class="combo__option" (click)="select(option)">{{ option }}</button>
            </li>
          }
        </ul>
      }
      @if (error() !== '') {
        <p class="combo__error" role="alert">{{ error() }}</p>
      }
    </div>
  `,
})
export class ComboFieldComponent {
  readonly label = input.required<string>();
  readonly inputId = input.required<string>();
  readonly options = input.required<readonly string[]>();
  readonly placeholder = input('');
  readonly error = input('');
  /** Opção escolhida; vazio enquanto nenhuma estiver escolhida. */
  readonly value = model('');

  protected readonly open = signal(false);
  protected readonly typed = signal<string | null>(null);
  protected readonly text = computed(() => this.typed() ?? this.value());
  protected readonly visible = computed(() => {
    const q = plain(this.typed() ?? '');

    return q === '' ? this.options() : this.options().filter(option => plain(option).includes(q));
  });

  protected type(event: Event): void {
    this.typed.set((event.target as HTMLInputElement).value);
    this.value.set('');
    this.open.set(true);
  }

  protected select(option: string): void {
    this.value.set(option);
    this.typed.set(null);
    this.open.set(false);
  }
}
