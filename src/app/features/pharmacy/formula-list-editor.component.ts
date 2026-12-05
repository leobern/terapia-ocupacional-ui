import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  type OnInit,
  type Signal,
  signal,
  untracked,
} from '@angular/core';

import { ChatMessageComponent } from '../../shared/components/chat-message/chat-message.component';
import { CheckboxComponent } from '../../shared/components/checkbox/checkbox.component';
import { FieldCardComponent } from '../../shared/components/field-card/field-card.component';
import { AiAssistantService } from '../../shared/services/ai-assistant.service';
import {
  AssistantEditorController,
  type EditorAction,
} from '../../shared/services/assistant-editor-controller.service';
import { scrollToTop } from '../../shared/utils/scroll-to-top';
import { FormulaMatch, matchFormulas, splitFormulaNames } from './formula-matcher';
import { Formula, FORMULA_CATEGORIES } from './formulas.models';

export const REQUEST_MAX_LENGTH = 2000;
/** Quantas fórmulas do catálogo viram chip de sugestão enquanto o campo está vazio. */
const SUGGESTION_COUNT = 3;

/**
 * "Padronizar por lista" (painel conversacional): o gestor escreve os nomes que usa, o app procura no catálogo e ele
 * confirma quais padronizar de uma vez. O que não existe vira um pedido de inclusão. Os nomes entram por três
 * caminhos equivalentes: o card, os chips de sugestão e o campo de mensagem. Ao digitar, os chips viram o CTA "Buscar
 * fórmulas"; depois da busca, viram "Padronizar N selecionadas" e "Pedir inclusão". A busca é por texto
 * (`matchFormulas`), não há IA.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ChatMessageComponent, CheckboxComponent, FieldCardComponent],
  selector: 'app-formula-list-editor',
  styleUrl: './formula-list-editor.component.scss',
  templateUrl: './formula-list-editor.component.html',
})
export class FormulaListEditorComponent implements OnInit {
  /** Catálogo da tela (signal): depois de padronizar, as opções já aparecem marcadas. */
  readonly formulas = input.required<Signal<readonly Formula[]>>();
  /** Padroniza as fórmulas e devolve os nomes das que falharam. */
  readonly standardize = input.required<(ids: readonly string[]) => Promise<readonly string[]>>();
  /** Registra um pedido de inclusão; rejeita se não enviar. */
  readonly request = input.required<(description: string) => Promise<void>>();
  readonly initialText = input('');

  protected readonly text = signal('');
  protected readonly searched = signal('');
  protected readonly selected = signal<ReadonlySet<string>>(new Set());
  protected readonly busy = signal(false);
  protected readonly feedback = signal<string | null>(null);
  protected readonly requested = signal(false);

  protected readonly matches = computed<readonly FormulaMatch[]>(() =>
    matchFormulas(this.searched(), this.formulas()()),
  );
  protected readonly queries = computed(() => splitFormulaNames(this.searched()));
  /** Fórmulas encontradas, sem repetir quando dois nomes caem na mesma. */
  protected readonly found = computed<readonly Formula[]>(() => {
    const byId = new Map<string, Formula>();

    for (const match of this.matches()) {
      for (const formula of match.candidates) {
        byId.set(formula.id, formula);
      }
    }

    return [...byId.values()];
  });
  protected readonly missing = computed(() =>
    this.matches()
      .filter(match => match.candidates.length === 0)
      .map(match => match.query),
  );
  protected readonly canSearch = computed(() => splitFormulaNames(this.text()).length > 0);
  protected readonly answer = computed(() => {
    const found = this.found().length;
    const missing = this.missing().length;
    const foundText = `${found} ${found === 1 ? 'fórmula' : 'fórmulas'}`;

    if (found === 0) {
      return 'Não encontrei nenhuma dessas fórmulas no catálogo. Você pode solicitar a inclusão delas.';
    }
    if (missing === 0) {
      return `Encontrei ${foundText} no catálogo. Você pode padronizar as encontradas.`;
    }

    return (
      `Encontrei ${foundText} no catálogo e ${missing} eu não encontrei. ` +
      'Você pode padronizar as encontradas ou solicitar inclusão da não encontrada.'
    );
  });

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** Chips acima do campo de mensagem: sugestões → CTA de busca → ações sobre o resultado. */
  private readonly actions = computed<readonly EditorAction[]>(() => {
    if (!this.searched()) {
      if (this.canSearch()) {
        return [{ id: 'search', label: 'Buscar fórmulas', primary: true }];
      }

      return this.formulas()()
        .filter(formula => !formula.standardized)
        .slice(0, SUGGESTION_COUNT)
        .map(formula => ({ id: `add:${formula.name}`, label: formula.name }));
    }
    const chips: EditorAction[] = [];

    if (this.selected().size > 0) {
      chips.push({ id: 'apply', label: `Padronizar ${this.selected().size} selecionada(s)`, primary: true });
    }
    if (this.missing().length > 0 && !this.requested()) {
      chips.push({
        id: 'request',
        label: this.missing().length === 1 ? 'Pedir inclusão da não encontrada' : 'Pedir inclusão das não encontradas',
      });
    }

    return chips;
  });

  constructor() {
    const assistant = inject(AiAssistantService);

    effect(() => {
      const dirty = this.text().trim() !== '' && this.feedback() === null;

      untracked(() => assistant.setContentDirty(dirty));
    });
    inject(DestroyRef).onDestroy(() => assistant.setContentDirty(false));
    const detach = inject(AssistantEditorController).attach({
      actions: this.actions,
      messageCta: 'Buscar fórmulas',
      placeholder: 'Escreva os nomes das fórmulas',
      run: id => this.run(id),
      send: message => {
        this.text.set(message);
        this.search();
      },
    });

    inject(DestroyRef).onDestroy(detach);
  }

  ngOnInit(): void {
    if (this.initialText()) {
      this.text.set(this.initialText());
      this.search();
    }
  }

  protected isChecked(formula: Formula): boolean {
    return formula.standardized || this.selected().has(formula.id);
  }

  /** "Nestlé · Enterais · Fechado": o que separa variantes de nome quase igual. */
  protected detail(formula: Formula): string {
    const category = FORMULA_CATEGORIES.find(item => item.key === formula.category)?.label;

    return [formula.manufacturer ?? 'Fabricante não informado', category, formula.route].filter(Boolean).join(' · ');
  }

  protected toggle(formula: Formula): void {
    if (formula.standardized) {
      return;
    }
    this.selected.update(current => {
      const next = new Set(current);

      if (!next.delete(formula.id)) {
        next.add(formula.id);
      }

      return next;
    });
  }

  private run(id: string): void {
    if (id === 'search') {
      this.search();
    } else if (id === 'apply') {
      void this.apply();
    } else if (id === 'request') {
      void this.requestMissing();
    } else if (id.startsWith('add:')) {
      const name = id.slice('add:'.length);

      this.text.update(current => (current.trim() ? `${current.trim()}\n${name}` : name));
    }
  }

  private search(): void {
    if (!this.canSearch()) {
      return;
    }
    this.feedback.set(null);
    this.requested.set(false);
    this.searched.set(this.text());
    this.scheduleScroll();
    // Só vem marcado o que não deixa dúvida (uma única opção); o resto o gestor escolhe.
    this.selected.set(
      new Set(
        this.matches()
          .filter(match => match.candidates.length === 1 && !match.candidates[0].standardized)
          .map(match => match.candidates[0].id),
      ),
    );
  }

  /** O balão do usuário sobe e vira o primeiro item da tela; a folga no fim deixa espaço para a rolagem. */
  private scheduleScroll(): void {
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const bubble = this.host.nativeElement.querySelector<HTMLElement>('.chat-message--user');

        if (bubble) {
          scrollToTop(bubble);
        }
      }),
    );
  }

  private async apply(): Promise<void> {
    const ids = [...this.selected()];

    if (this.busy() || ids.length === 0) {
      return;
    }
    this.busy.set(true);
    this.feedback.set(null);
    const failed = await this.standardize()(ids);
    const done = ids.length - failed.length;

    this.selected.set(new Set());
    this.feedback.set(
      failed.length === 0
        ? `${done} fórmula(s) padronizada(s) neste hospital.`
        : `${done} padronizada(s). Não foi possível salvar: ${failed.join(', ')}.`,
    );
    this.busy.set(false);
  }

  private async requestMissing(): Promise<void> {
    if (this.busy() || this.missing().length === 0) {
      return;
    }
    this.busy.set(true);
    this.feedback.set(null);
    const description = `Fórmulas não encontradas no catálogo: ${this.missing().join('; ')}`;

    try {
      await this.request()(description.slice(0, REQUEST_MAX_LENGTH));
      this.requested.set(true);
      this.feedback.set('Pedido de inclusão enviado. Ele aparece em "Pedidos de inclusão", na Farmácia.');
    } catch {
      this.feedback.set('Não foi possível enviar o pedido. Tente novamente.');
    } finally {
      this.busy.set(false);
    }
  }
}
