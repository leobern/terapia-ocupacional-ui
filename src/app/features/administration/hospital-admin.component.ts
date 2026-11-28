import { ChangeDetectionStrategy, Component, computed, effect, inject, type OnInit, signal } from '@angular/core';

import { Role, SessionRoleReader } from '../../shared/auth/session-role';
import { ButtonComponent } from '../../shared/components/button/button.component';
import {
  DataTableActionDirective,
  DataTableCellDirective,
  DataTableColumn,
  DataTableComponent,
} from '../../shared/components/data-table/data-table.component';
import { DataTableSort } from '../../shared/components/data-table/data-table-sort';
import { IconButtonComponent } from '../../shared/components/icon-button/icon-button.component';
import { PageContainerComponent } from '../../shared/components/page-container/page-container.component';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { SearchFieldComponent } from '../../shared/components/search-field/search-field.component';
import { type StateKind, stateKindOfError } from '../../shared/components/state-message/state-kind';
import { StateMessageComponent } from '../../shared/components/state-message/state-message.component';
import { AiAssistantService } from '../../shared/services/ai-assistant.service';
import { type ScreenAction, ScreenActionsService } from '../../shared/services/screen-actions.service';
import { HOSPITALS_CONTEXT } from '../../shared/services/screen-contexts';
import { AdminHospital, plural } from './administration.models';
import { AdministrationApi } from './administration-api';
import { HospitalEditorComponent } from './hospital-editor.component';

const DATE = new Intl.DateTimeFormat('pt-BR');
/** Colunas da tabela de Hospitais (Figma Hospitais · Desktop · 1); larguras padrão e mínimas em px, ajustáveis. */
const COLUMNS: readonly DataTableColumn[] = [
  { key: 'name', label: 'Hospital', minWidth: 200, sortable: true, width: 300 },
  { key: 'address', label: 'Endereço', minWidth: 180, sortable: true, width: 280 },
  { key: 'people', label: 'Pessoas', minWidth: 100, sortable: true, width: 120 },
  { key: 'manager', label: 'Gestor', minWidth: 150, sortable: true, width: 200 },
  { key: 'patients', label: 'Pacientes ativos', minWidth: 130, sortable: true, width: 160 },
  { key: 'createdAt', label: 'Cadastrado em', minWidth: 130, sortable: true, width: 160 },
  { key: 'status', label: 'Situação', minWidth: 160, sortable: true, width: 220 },
];
const hospitalKey = (hospital: AdminHospital): number => hospital.id;

type LoadStatus = 'loading' | 'ready' | 'error';

/**
 * Hospitais (Figma Hospitais · Desktop · 1 e 2): lista da visão do administrador. Só o ADMIN cadastra, edita e
 * inativa (o GESTOR só vê os dele). Sem geolocalização nem raio.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ButtonComponent,
    DataTableActionDirective,
    DataTableCellDirective,
    DataTableComponent,
    IconButtonComponent,
    PageContainerComponent,
    PageHeaderComponent,
    SearchFieldComponent,
    StateMessageComponent,
  ],
  selector: 'app-hospital-admin',
  styleUrl: './hospital-admin.component.scss',
  templateUrl: './hospital-admin.component.html',
})
export class HospitalAdminComponent implements OnInit {
  readonly columns = COLUMNS;
  readonly rowKey = hospitalKey;
  readonly status = signal<LoadStatus>('loading');
  /** Tipo do erro de tela, decidido pelo status da falha. */
  readonly errorKind = signal<StateKind>('error');
  readonly hospitals = signal<readonly AdminHospital[]>([]);
  readonly search = signal('');
  readonly error = signal<string | null>(null);
  readonly isAdmin = inject(SessionRoleReader).read() === Role.ADMIN;

  /** Ordenação pelo título da coluna (a mesma da lista de Pacientes). */
  readonly sort = new DataTableSort<AdminHospital>();
  readonly visible = computed(() => {
    const term = this.search().trim().toLowerCase();
    const found = this.hospitals().filter(h => term === '' || h.nome.toLowerCase().includes(term));

    return this.sort.apply(found, {
      address: h => h.endereco,
      createdAt: h => h.criadoEm,
      manager: h => h.gestor,
      name: h => h.nome,
      patients: h => h.pacientes,
      people: h => h.pessoas,
      status: h => (h.ativo ? 'Ativo' : 'Inativo'),
    });
  });
  readonly inactive = computed(() => this.hospitals().filter(h => !h.ativo).length);

  private readonly api = inject(AdministrationApi);
  private readonly assistant = inject(AiAssistantService);
  private readonly screenActions = inject(ScreenActionsService);

  /** Atalhos da tela (padrão de cadastro): só o administrador cadastra hospital. */
  constructor() {
    effect(onCleanup => {
      onCleanup(this.screenActions.registerContext(HOSPITALS_CONTEXT));
    });
    effect(onCleanup => {
      onCleanup(this.screenActions.register(this.isAdmin ? [this.editorAction(null)] : []));
    });
  }

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  async load(): Promise<void> {
    this.status.set('loading');
    try {
      this.hospitals.set(await this.api.listHospitals());
      this.status.set('ready');
    } catch (failure) {
      this.errorKind.set(stateKindOfError(failure));
      this.status.set('error');
    }
  }

  subtitle(): string {
    const total = this.hospitals().length;
    const off = this.inactive();

    const inactive = off > 0 ? ` · ${plural(off, 'inativo', 'inativos')}` : '';

    return plural(total, 'hospital', 'hospitais') + inactive;
  }

  createdLabel(hospital: AdminHospital): string {
    return hospital.criadoEm ? DATE.format(new Date(hospital.criadoEm)) : '—';
  }

  /** Clique na linha da tabela: o administrador abre a edição do hospital. */
  onRowClick(row: unknown): void {
    if (this.isAdmin) {
      this.openEdit(row as AdminHospital);
    }
  }

  openCreate(): void {
    this.openEditor(null);
  }

  openEdit(hospital: AdminHospital): void {
    this.openEditor(hospital);
  }

  async toggleActive(hospital: AdminHospital): Promise<void> {
    try {
      await this.api.setHospitalActive(hospital.id, !hospital.ativo);
      await this.load();
    } catch (error) {
      this.error.set(
        (error as { status?: number }).status === 422
          ? 'Hospital com pacientes não pode ser inativado.'
          : 'Não foi possível alterar o hospital.',
      );
    }
  }

  /** Cadastro/edição no painel lateral conversacional (100%, logo da IA, texto digitado, cards depois). */
  private openEditor(hospital: AdminHospital | null): void {
    this.error.set(null);
    this.assistant.openAction(this.editorAction(hospital));
  }

  private editorAction(hospital: AdminHospital | null): ScreenAction {
    return {
      editor: {
        component: HospitalEditorComponent,
        description: 'Informe o nome e o endereço. Depois de salvar, convide o primeiro gestor pela Equipe.',
        inputs: { hospital, saved: (): void => void this.load() },
        title: hospital ? 'Editar hospital' : 'Cadastrar hospital',
      },
      id: 'hospital-form',
      label: hospital ? 'Editar hospital' : 'Cadastrar hospital',
    };
  }
}
