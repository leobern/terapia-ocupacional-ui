import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  type OnInit,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';

import { ButtonComponent } from '../../shared/components/button/button.component';
import { ConfirmDialogComponent } from '../../shared/components/confirm-dialog/confirm-dialog.component';
import {
  DataTableActionDirective,
  DataTableCellDirective,
  type DataTableColumn,
  DataTableComponent,
} from '../../shared/components/data-table/data-table.component';
import { DataTableSort } from '../../shared/components/data-table/data-table-sort';
import { IconButtonComponent } from '../../shared/components/icon-button/icon-button.component';
import { PageContainerComponent } from '../../shared/components/page-container/page-container.component';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { SearchFieldComponent } from '../../shared/components/search-field/search-field.component';
import { type StateKind, stateKindOfError } from '../../shared/components/state-message/state-kind';
import { StateMessageComponent } from '../../shared/components/state-message/state-message.component';
import { SwitchComponent } from '../../shared/components/switch/switch.component';
import { AiAssistantService } from '../../shared/services/ai-assistant.service';
import {
  FormSubmitError,
  type FormValues,
  type ScreenAction,
  ScreenActionsService,
  type ScreenCommand,
} from '../../shared/services/screen-actions.service';
import { PHARMACY_CONTEXT } from '../../shared/services/screen-contexts';
import { HospitalContextService } from '../home/hospital-context.service';
import { UnreadNotificationsReader } from '../home/unread-notifications-reader';
import { FormulaDetailEditorComponent } from './formula-detail-editor.component';
import { FormulaListEditorComponent } from './formula-list-editor.component';
import { findInCatalog } from './formula-matcher';
import { Formula, FORMULA_CATEGORIES, FormulaRequest } from './formulas.models';
import { FormulasApi } from './formulas-api';
import { RequestCardComponent } from './request-card.component';
import { RequestDetailEditorComponent } from './request-detail-editor.component';

type LoadStatus = 'loading' | 'ready' | 'error';

/** Colunas da tabela do catálogo (Figma Farmácia · Desktop · 3); larguras padrão e mínimas em px, ajustáveis. */
const COLUMNS: readonly DataTableColumn[] = [
  { key: 'name', label: 'Fórmula', minWidth: 220, sortable: true, width: 320 },
  { key: 'manufacturer', label: 'Fabricante', minWidth: 140, sortable: true, width: 200 },
  { key: 'category', label: 'Categoria', minWidth: 140, sortable: true, width: 180 },
  { key: 'kcal', label: 'kcal/mL', minWidth: 90, sortable: true, width: 110 },
  { key: 'protein', label: 'Proteína g/mL', minWidth: 120, sortable: true, width: 140 },
  { key: 'route', label: 'Via', minWidth: 110, sortable: true, width: 140 },
  { key: 'restrictions', label: 'Restrições', minWidth: 200, width: 260 },
  { align: 'center', key: 'standardized', label: 'Padronizar', minWidth: 110, sortable: true, width: 130 },
];

function formulaKey(formula: Formula): string {
  return formula.id;
}

function normalize(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

/**
 * Tela "Farmácia" (spec 012, US-009-2-01): catálogo compartilhado por categoria e padronização
 * por hospital. Rota exclusiva do gestor (`gestorGuard`). Sem desenho no Figma: montada com os
 * tokens do design system. Offline: o catálogo já carregado segue visível; marcar/desmarcar não.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ButtonComponent,
    ConfirmDialogComponent,
    DataTableActionDirective,
    DataTableCellDirective,
    DataTableComponent,
    IconButtonComponent,
    PageContainerComponent,
    PageHeaderComponent,
    RequestCardComponent,
    SearchFieldComponent,
    StateMessageComponent,
    SwitchComponent,
  ],
  selector: 'app-pharmacy',
  styleUrl: './pharmacy.component.scss',
  templateUrl: './pharmacy.component.html',
})
export class PharmacyComponent implements OnInit {
  protected readonly hospital = inject(HospitalContextService).selected;
  protected readonly hospitalStatus = inject(HospitalContextService).status;
  /** Tipo do erro de tela do catálogo, decidido pelo status da falha. */
  protected readonly errorKind = signal<StateKind>('error');
  /** A carga dos hospitais não traz status: sem rede quando o navegador está offline; senão erro ao carregar. */
  protected readonly hospitalsErrorKind = computed<StateKind>(() => stateKindOfError(null));
  protected readonly unreadCount = signal(0);
  protected readonly status = signal<LoadStatus>('loading');
  protected readonly formulas = signal<readonly Formula[]>([]);
  protected readonly online = signal(navigator.onLine);
  protected readonly saveError = signal<string | null>(null);
  protected readonly savingId = signal<string | null>(null);
  protected readonly requests = signal<readonly FormulaRequest[]>([]);
  protected readonly notice = signal<string | null>(null);
  protected readonly search = signal('');
  protected readonly columns = COLUMNS;
  protected readonly rowKey = formulaKey;
  /** Fórmula aguardando a confirmação de "Padronizar" (ligar o switch pergunta antes). */
  protected readonly toConfirm = signal<Formula | null>(null);
  protected readonly confirmMessage = computed(() => {
    const formula = this.toConfirm();

    if (formula === null) {
      return '';
    }
    const place = this.hospital()?.name ?? 'deste hospital';
    const where = this.hospital() ? `do ${place}` : place;

    return `“${formula.name}” passará a aparecer na prescrição ${where}. Você pode desmarcar depois.`;
  });
  /** Ordenação pelo título da coluna (a mesma da lista de Pacientes). */
  protected readonly sort = new DataTableSort<Formula>();

  protected readonly visible = computed(() => {
    const term = normalize(this.search());
    const found = this.formulas().filter(
      formula =>
        term === '' || normalize(formula.name).includes(term) || normalize(formula.manufacturer ?? '').includes(term),
    );

    return this.sort.apply(found, {
      category: formula => this.categoryLabel(formula),
      kcal: formula => formula.kcalPerMl,
      manufacturer: formula => formula.manufacturer,
      name: formula => formula.name,
      protein: formula => formula.proteinPerMl,
      route: formula => formula.route,
      standardized: formula => (formula.standardized ? 0 : 1),
    });
  });
  /** Fórmula aberta no painel: a linha dela fica ativa (mesmo fundo do item ativo do menu) enquanto o painel segue aberto. */
  protected readonly openedFormulaId = signal<string | null>(null);
  protected readonly standardizedCount = computed(() => this.formulas().filter(formula => formula.standardized).length);

  /** Pedido já avisado como parecido com algo do catálogo: enviar o mesmo texto de novo confirma. */
  private warnedRequest = '';
  private readonly api = inject(FormulasApi);
  private readonly context = inject(HospitalContextService);
  private readonly router = inject(Router);
  private readonly unread = inject(UnreadNotificationsReader);
  private readonly screenActions = inject(ScreenActionsService);
  private readonly assistant = inject(AiAssistantService);

  constructor() {
    effect(onCleanup => {
      onCleanup(this.screenActions.registerContext(PHARMACY_CONTEXT));
    });

    const onOnline = (): void => this.online.set(true);
    const onOffline = (): void => this.online.set(false);

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    inject(DestroyRef).onDestroy(() => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    });

    // Atalhos da tela (padrão de cadastro): "Solicitar fórmula" abre o formulário em cards.
    // Offline a ação sai dos atalhos (US-009-2-02, cenário 4).
    effect(onCleanup => {
      const actions: readonly ScreenAction[] = this.online()
        ? [
            this.listAction(),
            {
              form: {
                fields: [
                  {
                    id: 'description',
                    kind: 'text',
                    label: 'Qual fórmula você quer solicitar?',
                    placeholder: 'Nome, fabricante e características da fórmula',
                    required: true,
                  },
                ],
                submit: (values): Promise<void> => this.requestFormula(values),
                submitLabel: 'Solicitar fórmula',
                title: 'Solicitar fórmula',
              },
              id: 'request-formula',
              label: 'Solicitar fórmula',
            },
          ]
        : [];

      onCleanup(this.screenActions.register(actions));
    });

    // Nomes escritos no campo de mensagem do assistente abrem a busca já preenchida.
    effect(onCleanup => {
      if (this.online()) {
        onCleanup(this.screenActions.registerCommandHandler(command => this.openListFromCommand(command)));
      }
    });

    effect(() => {
      const hospitalId = this.hospital()?.id;

      this.notice.set(null);
      this.requests.set([]);
      this.warnedRequest = '';
      if (hospitalId) {
        void this.load(hospitalId);
        void this.loadRequests(hospitalId);
      }
    });
  }

  async ngOnInit(): Promise<void> {
    // Falha anterior ao carregar os hospitais: tenta de novo ao abrir a tela (como a Home).
    if (this.hospitalStatus() === 'error') {
      void this.context.load();
    }
    this.unreadCount.set(await this.unread.countUnread().catch(() => 0));
  }

  protected reloadHospitals(): void {
    void this.context.load();
  }

  protected subtitle(): string {
    const name = this.hospital()?.name;
    const total = this.formulas().length;
    const counts = total === 0 ? '' : `${total} fórmulas · ${this.standardizedCount()} padronizadas`;

    return [name, counts].filter(Boolean).join(' · ') || 'Fórmulas padronizadas ficam disponíveis na prescrição.';
  }

  /** "Padronizar por lista": o CTA principal do cabeçalho abre a mesma ação dos atalhos. */
  protected openList(): void {
    this.assistant.openAction(this.listAction());
  }

  /** Ligar o switch pergunta antes (a fórmula passa a aparecer na prescrição); desligar é direto. */
  protected askToggle(formula: Formula): Promise<void> {
    if (formula.standardized) {
      return this.toggle(formula);
    }
    this.toConfirm.set(formula);

    return Promise.resolve();
  }

  protected confirmStandardize(): void {
    const formula = this.toConfirm();

    this.toConfirm.set(null);
    if (formula !== null) {
      void this.toggle(formula);
    }
  }

  /** Linha ativa da tabela: a da fórmula aberta no painel (mesmo fundo do item ativo do menu). */
  protected readonly rowState = (formula: Formula): 'active' | null =>
    this.assistant.isOpen() &&
    this.assistant.activeAction()?.id === 'formula-detail' &&
    formula.id === this.openedFormulaId()
      ? 'active'
      : null;

  /** Linha da tabela (ou da lista no celular): abre o detalhe da fórmula no painel lateral. */
  protected openFormula(formula: Formula): void {
    this.openedFormulaId.set(formula.id);
    this.assistant.openAction(this.formulaAction(formula));
  }

  /** Card de pedido de inclusão: abre quem pediu e o quê; o administrador decide ali. */
  protected openRequest(request: FormulaRequest): void {
    this.assistant.openAction({
      compact: true,
      editor: {
        component: RequestDetailEditorComponent,
        description: '',
        inputs: {
          canDecide: this.online(),
          decide: (item: FormulaRequest, include: boolean): Promise<void> => this.decideRequest(item, include),
          hospitalName: this.hospital()?.name ?? '',
          request,
        },
        title: 'Pedido de inclusão',
      },
      id: 'request-detail',
      label: 'Pedido de inclusão',
    });
  }

  protected categoryLabel(formula: Formula): string {
    return FORMULA_CATEGORIES.find(category => category.key === formula.category)?.label ?? '';
  }

  /** "Sem lactose · Sem glúten · Com fibra"; "—" quando nada se sabe. */
  protected restrictions(formula: Formula): string {
    const parts = [
      formula.fiber === true ? 'Com fibra' : null,
      formula.sucrose === false ? 'Sem sacarose' : null,
      formula.lactose === false ? 'Sem lactose' : null,
      formula.gluten === false ? 'Sem glúten' : null,
    ].filter((part): part is string => part !== null);

    return parts.length === 0 ? '—' : parts.join(' · ');
  }

  /** Linha de composição da lista mobile: "1,00 kcal/mL · 0,044 g prot./mL"; vazia quando nada foi informado. */
  protected compositionLine(formula: Formula): string {
    if (formula.kcalPerMl === null && formula.proteinPerMl === null) {
      return '';
    }
    const per = formula.unit === 'g' ? 'g' : 'mL';
    const format = (value: number | null): string =>
      value === null ? '—' : value.toLocaleString('pt-BR', { maximumFractionDigits: 5 });

    return `${format(formula.kcalPerMl)} kcal/${per} · ${format(formula.proteinPerMl)} g prot./${per}`;
  }

  /** Densidade por mL (ou "/g" nos pós e módulos); "—" quando não informada. */
  protected density(value: number | null, formula: Formula): string {
    if (value === null) {
      return '—';
    }

    return value.toLocaleString('pt-BR', { maximumFractionDigits: 5 }) + (formula.unit === 'g' ? ' /g' : '');
  }

  protected openNotifications(): void {
    void this.router.navigate(['/notifications']);
  }

  protected bellLabel(): string {
    const count = this.unreadCount();

    return count > 0 ? `Notificações, ${count} não lidas` : 'Notificações';
  }

  protected async load(hospitalId = this.hospital()?.id): Promise<void> {
    if (!hospitalId) {
      return;
    }
    this.status.set('loading');
    try {
      this.formulas.set(await this.api.list(hospitalId));
      this.status.set('ready');
    } catch (failure) {
      this.errorKind.set(stateKindOfError(failure));
      this.status.set('error');
    }
  }

  protected async toggle(formula: Formula): Promise<void> {
    const hospitalId = this.hospital()?.id;

    if (!hospitalId || !this.online() || this.savingId()) {
      return;
    }
    this.saveError.set(null);
    this.savingId.set(formula.id);
    try {
      await this.api.setStandardized(hospitalId, formula.id, !formula.standardized);
      this.formulas.update(list =>
        list.map(item => (item.id === formula.id ? { ...item, standardized: !formula.standardized } : item)),
      );
    } catch {
      this.saveError.set(`Não foi possível salvar a padronização de "${formula.name}". Tente novamente.`);
    } finally {
      this.savingId.set(null);
    }
  }

  /** Envia o pedido pelo formulário dos atalhos; lançar erro mantém o formulário aberto com as respostas. */
  private async requestFormula(values: FormValues): Promise<void> {
    const hospitalId = this.hospital()?.id;
    const description = typeof values['description'] === 'string' ? values['description'].trim() : '';

    if (!hospitalId || !this.online() || !description) {
      throw new Error('Solicitação indisponível');
    }
    this.checkCatalog(description);
    await this.sendRequest(description);
    this.warnedRequest = '';
  }

  /** Já existe: em vez do pedido, oferece padronizar ali mesmo (a busca por lista, já preenchida e marcada). */
  private rejectKnown(exact: readonly Formula[], names: (list: readonly Formula[]) => string): never {
    const pending = exact.filter(formula => !formula.standardized);

    if (pending.length === 0) {
      throw new FormSubmitError(`Já está padronizada neste hospital: ${names(exact)}. Não é preciso pedir.`);
    }
    const list = pending.map(formula => formula.name).join('\n');

    throw new FormSubmitError(`Já está no catálogo: ${names(pending)}. Não é preciso pedir.`, {
      label: 'Padronizar agora',
      run: () => this.assistant.openAction(this.listAction(list)),
    });
  }

  /** Barra o pedido do que já existe; do que só é parecido, avisa uma vez. */
  private checkCatalog(description: string): void {
    const { exact, similar } = findInCatalog(description, this.formulas());
    const names = (list: readonly Formula[]): string =>
      list
        .slice(0, 3)
        .map(formula => formula.name)
        .join(', ');

    if (exact.length > 0) {
      this.rejectKnown(exact, names);
    }
    if (similar.length > 0 && this.warnedRequest !== description) {
      this.warnedRequest = description;
      throw new FormSubmitError(
        `Há fórmulas parecidas no catálogo: ${names(similar)}. Se a sua for outra, envie de novo para confirmar.`,
      );
    }
  }

  private async sendRequest(description: string): Promise<void> {
    const hospitalId = this.hospital()?.id;

    if (!hospitalId || !this.online()) {
      throw new Error('Solicitação indisponível');
    }
    await this.api.requestFormula(hospitalId, description);
    this.notice.set('Pedido enviado. A equipe Conductia faz o cadastro da fórmula.');
    await this.loadRequests(hospitalId);
  }

  /** Os pedidos são complementares: se não carregarem, o catálogo segue funcionando. */
  private async loadRequests(hospitalId: number): Promise<void> {
    const requests = await this.api.listRequests(hospitalId).catch(() => []);

    if (this.hospital()?.id === hospitalId) {
      this.requests.set(requests);
    }
  }

  /** Padroniza as escolhidas; devolve os nomes das que não foram salvas. */
  private async standardizeMany(ids: readonly string[]): Promise<readonly string[]> {
    const chosen = this.formulas().filter(item => ids.includes(item.id));
    const saved = await Promise.allSettled(chosen.map(formula => this.standardizeOne(formula.id)));

    return chosen.filter((_, index) => saved[index].status === 'rejected').map(formula => formula.name);
  }

  private async standardizeOne(formulaId: string): Promise<void> {
    const hospitalId = this.hospital()?.id;

    if (!hospitalId || !this.online()) {
      throw new Error('Padronização indisponível');
    }
    await this.api.setStandardized(hospitalId, formulaId, true);
    this.formulas.update(list => list.map(item => (item.id === formulaId ? { ...item, standardized: true } : item)));
  }

  private detailDescription(formula: Formula): string {
    const maker = formula.manufacturer ? ` da ${formula.manufacturer}` : '';

    return `${this.categoryLabel(formula)}${maker}. Veja a composição e as restrições e decida se ela fica padronizada neste hospital.`;
  }

  private async decideRequest(request: FormulaRequest, include: boolean): Promise<void> {
    const hospitalId = this.hospital()?.id;

    if (!hospitalId || !this.online()) {
      throw new Error('Decisão indisponível');
    }
    await this.api.decideRequest(hospitalId, request.id, include);
    this.notice.set(
      include ? 'Pedido aceito. A equipe Conductia faz o cadastro da fórmula.' : 'Pedido registrado como não incluído.',
    );
    await this.loadRequests(hospitalId);
  }

  /** Detalhe da fórmula no painel conversacional (abre em 480px e pode ser estendido). */
  private formulaAction(formula: Formula): ScreenAction {
    return {
      compact: true,
      editor: {
        component: FormulaDetailEditorComponent,
        description: this.detailDescription(formula),
        inputs: {
          correct: (item: Formula): void => this.assistant.openAction(this.correctionAction(item)),
          canChange: (): boolean => this.online() && this.savingId() === null,
          formulaOf: (): Formula | undefined => this.formulas().find(item => item.id === formula.id),
          hospitalName: this.hospital()?.name ?? '',
          toggle: (item: Formula): Promise<void> => this.askToggle(item),
        },
        title: formula.name,
      },
      id: 'formula-detail',
      label: formula.name,
    };
  }

  /** "Pedir correção dos dados": cadastro conversacional com o que precisa ser corrigido; vira um pedido para a equipe. */
  private correctionAction(formula: Formula): ScreenAction {
    return {
      form: {
        fields: [
          {
            id: 'description',
            kind: 'text',
            label: 'O que precisa ser corrigido?',
            placeholder: 'Descreva o dado e o valor correto',
            required: true,
          },
        ],
        submit: (values): Promise<void> =>
          this.sendRequest(`Correção de dados de ${formula.name}: ${String(values['description'] ?? '').trim()}`),
        submitLabel: 'Enviar correção',
        title: 'Pedir correção dos dados',
      },
      id: 'correct-formula',
      label: 'Pedir correção dos dados',
      parent: this.formulaAction(formula),
    };
  }

  private listAction(initialText = ''): ScreenAction {
    return {
      editor: {
        component: FormulaListEditorComponent,
        description:
          'Escreva os nomes das fórmulas que você usa. Eu procuro no catálogo e você confirma quais padronizar.',
        hint: 'Você também pode escrever os nomes no campo de mensagem.',
        inputs: {
          formulas: this.formulas.asReadonly(),
          initialText,
          request: (description: string): Promise<void> => this.sendRequest(description),
          standardize: (ids: readonly string[]): Promise<readonly string[]> => this.standardizeMany(ids),
        },
        title: 'Padronizar por lista',
      },
      id: 'standardize-list',
      label: 'Padronizar por lista',
    };
  }

  /** Áudio ainda não é entendido (sem IA): rejeitar mostra "IA indisponível". */
  private openListFromCommand(command: ScreenCommand): Promise<void> {
    if (command.kind !== 'text') {
      return Promise.reject(new Error('Áudio indisponível'));
    }
    this.assistant.openAction(this.listAction(command.text));

    return Promise.resolve();
  }
}
