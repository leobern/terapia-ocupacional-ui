import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input } from '@angular/core';

import { SwitchComponent } from '../../shared/components/switch/switch.component';
import {
  AssistantEditorController,
  type EditorAction,
} from '../../shared/services/assistant-editor-controller.service';
import { Formula, FORMULA_CATEGORIES } from './formulas.models';

/**
 * Detalhe da fórmula (Figma Farmácia · 4904:22293): composição, restrições e a situação no hospital, com o switch de
 * padronizar (o mesmo da tabela). Abre no painel CONVERSACIONAL (o usuário escolheu a fórmula, então já há uma ação em
 * curso): as ações viram chips acima do campo de mensagem — "Pedir correção dos dados" e "Padronizar/Despadronizar".
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SwitchComponent],
  selector: 'app-formula-detail-editor',
  styleUrl: './formula-detail-editor.component.scss',
  templateUrl: './formula-detail-editor.component.html',
})
export class FormulaDetailEditorComponent {
  /** Lê a fórmula atual: o painel acompanha a padronização feita aqui ou na tabela. */
  readonly formulaOf = input.required<() => Formula | undefined>();
  readonly hospitalName = input('');
  readonly canChange = input<() => boolean>(() => true);
  readonly toggle = input.required<(formula: Formula) => Promise<void>>();
  /** Abre o pedido de correção dos dados desta fórmula. */
  readonly correct = input.required<(formula: Formula) => void>();

  protected readonly formula = computed(() => this.formulaOf()());
  protected readonly categoryLabel = computed(
    () => FORMULA_CATEGORIES.find(category => category.key === this.formula()?.category)?.label ?? '',
  );

  /** Chips do rodapé: pedir correção e padronizar/despadronizar (conforme a situação atual). */
  private readonly actions = computed<readonly EditorAction[]>(() => [
    { id: 'correct', label: 'Pedir correção dos dados' },
    { id: 'toggle', label: this.formula()?.standardized ? 'Despadronizar' : 'Padronizar' },
  ]);

  constructor() {
    const detach = inject(AssistantEditorController).attach({
      actions: this.actions,
      placeholder: 'Escreva a sua mensagem',
      run: id => {
        const formula = this.formula();

        if (formula === undefined) {
          return;
        }
        if (id === 'correct') {
          this.correct()(formula);
        } else if (id === 'toggle' && this.canChange()()) {
          void this.toggle()(formula);
        }
      },
    });

    inject(DestroyRef).onDestroy(detach);
  }

  protected unit(formula: Formula): string {
    return formula.unit === 'g' ? 'g' : 'mL';
  }

  protected number(value: number | null): string {
    return value === null ? 'N/A' : value.toLocaleString('pt-BR', { maximumFractionDigits: 5 });
  }

  protected text(value: string | null): string {
    return value || 'N/A';
  }

  protected yesNo(value: boolean | null): string {
    if (value === null) {
      return 'Sem informação';
    }

    return value ? 'Sim' : 'Não';
  }

  protected change(): void {
    const formula = this.formula();

    if (formula !== undefined) {
      void this.toggle()(formula);
    }
  }
}
