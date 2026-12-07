import {
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';

import { ClickOutsideDirective } from '../../directives/click-outside.directive';
import { PhIconComponent } from '../../icons/ph-icon/ph-icon.component';

/**
 * Seleção de uma opção em formulário (Thiago, 2026-12-07): o gatilho fechado tem o visual do campo e, ao tocar, abre a
 * lista flutuante no mesmo visual do seletor de hospital da Home (superfície com sombra, opção de 48px, a escolhida em
 * pílula). A lista vai para a camada superior do navegador, então não é cortada pela rolagem do painel. Em todo
 * formulário, uma seleção usa este componente, nunca o `<select>` nativo.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ClickOutsideDirective, PhIconComponent],
  selector: 'app-dropdown-select',
  styleUrl: './dropdown-select.component.scss',
  templateUrl: './dropdown-select.component.html',
})
export class DropdownSelectComponent {
  readonly options = input.required<readonly string[]>();
  readonly value = input('');
  readonly placeholder = input('Selecione');
  readonly inputId = input('');
  readonly ariaLabel = input('');
  readonly disabled = input(false);
  /** Gatilho com borda própria (fora de um card de campo). */
  readonly boxed = input(false);
  readonly valueChange = output<string>();

  protected readonly open = signal(false);
  protected readonly position = signal({ left: 0, top: 0, width: 0 });

  private readonly trigger = viewChild<ElementRef<HTMLButtonElement>>('trigger');
  private readonly list = viewChild<ElementRef<HTMLElement>>('list');

  constructor() {
    // A lista vai para a camada superior do navegador: não é cortada pela rolagem do painel.
    effect(() => {
      const element = this.list()?.nativeElement;

      if (element !== undefined && !element.matches(':popover-open')) {
        element.showPopover();
      }
    });
  }

  protected toggle(): void {
    if (this.disabled()) {
      return;
    }
    if (!this.open()) {
      const rect = this.trigger()?.nativeElement.getBoundingClientRect();

      if (rect !== undefined) {
        this.position.set({ left: rect.left, top: rect.bottom + 4, width: rect.width });
      }
    }
    this.open.update(value => !value);
  }

  protected choose(option: string): void {
    this.valueChange.emit(option);
    this.open.set(false);
    this.trigger()?.nativeElement.focus();
  }

  protected close(): void {
    this.open.set(false);
  }

  protected onOptionKey(event: KeyboardEvent, option: string): void {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.choose(option);
    } else if (event.key === 'Escape') {
      this.close();
      this.trigger()?.nativeElement.focus();
    }
  }
}
