import { ChangeDetectionStrategy, Component, computed, effect, inject, type OnInit, signal } from '@angular/core';
import { Router } from '@angular/router';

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
import { UserAvatarComponent } from '../../shared/components/user-avatar/user-avatar.component';
import { AiAssistantService } from '../../shared/services/ai-assistant.service';
import { type ScreenAction, ScreenActionsService } from '../../shared/services/screen-actions.service';
import { TEAM_CONTEXT } from '../../shared/services/screen-contexts';
import { plural, ROLE_LABELS, STATUS_LABELS, TeamMember } from './administration.models';
import { AdministrationApi } from './administration-api';
import { InviteEditorComponent } from './invite-editor.component';

const pad = (value: number): string => String(value).padStart(2, '0');
const formatDay = (date: Date): string => `${pad(date.getDate())}/${pad(date.getMonth() + 1)}`;
const sameDay = (a: Date, b: Date): boolean =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/** "Hoje, 08:12", "Ontem, 19:03" ou "24/11, 10:05" (Figma Equipe · Desktop · 1). */
export function formatMoment(date: Date, now: Date): string {
  const yesterday = new Date(now);

  yesterday.setDate(now.getDate() - 1);
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`;

  if (sameDay(date, now)) {
    return `Hoje, ${time}`;
  }

  return `${sameDay(date, yesterday) ? 'Ontem' : formatDay(date)}, ${time}`;
}

/** Colunas da tabela da Equipe (Figma Equipe · Desktop · 1); larguras padrão e mínimas em px, ajustáveis pelo usuário. */
const COLUMNS: readonly DataTableColumn[] = [
  { key: 'name', label: 'Pessoa', minWidth: 220, sortable: true, width: 320 },
  { key: 'role', label: 'Papel', minWidth: 120, sortable: true, width: 160 },
  { key: 'hospitals', label: 'Hospitais', minWidth: 100, sortable: true, width: 120 },
  { key: 'email', label: 'E-mail', minWidth: 190, sortable: true, width: 260 },
  { key: 'access', label: 'Último acesso', minWidth: 140, sortable: true, width: 190 },
  { key: 'invitedBy', label: 'Convidado por', minWidth: 140, sortable: true, width: 200 },
  { key: 'status', label: 'Situação', minWidth: 160, sortable: true, width: 200 },
];
const memberKey = (member: TeamMember): string => String(member.usuarioId ?? 'c' + member.conviteId);

type LoadStatus = 'loading' | 'ready' | 'error';

function normalize(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

/** Equipe (Figma Equipe · Desktop · 1 e Mobile · 1): lista com busca ao lado do CTA "Convidar pessoa" e estado vazio. */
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
    UserAvatarComponent,
  ],
  selector: 'app-team-list',
  styleUrl: './team-list.component.scss',
  templateUrl: './team-list.component.html',
})
export class TeamListComponent implements OnInit {
  readonly status = signal<LoadStatus>('loading');
  /** Tipo do erro de tela, decidido pelo status da falha. */
  readonly errorKind = signal<StateKind>('error');
  readonly members = signal<readonly TeamMember[]>([]);
  readonly search = signal('');
  readonly actionError = signal<string | null>(null);
  readonly columns = COLUMNS;
  readonly rowKey = memberKey;

  /** Ordenação pelo título da coluna (a mesma da lista de Pacientes). */
  readonly sort = new DataTableSort<TeamMember>();
  readonly visible = computed(() => {
    const term = normalize(this.search());
    const found = this.members().filter(
      member => term === '' || normalize(member.nome).includes(term) || normalize(member.email).includes(term),
    );

    return this.sort.apply(found, {
      access: member => (member.situacao === 'CONVIDADO' ? member.convidadoEm : member.ultimoAcesso),
      email: member => member.email,
      hospitals: member => member.hospitais.length,
      invitedBy: member => member.convidadoPor,
      name: member => member.nome,
      role: member => ROLE_LABELS[member.papel],
      status: member => STATUS_LABELS[member.situacao],
    });
  });
  readonly pendingInvites = computed(() => this.members().filter(m => m.situacao === 'CONVIDADO').length);

  private readonly api = inject(AdministrationApi);
  private readonly router = inject(Router);
  private readonly assistant = inject(AiAssistantService);
  private readonly screenActions = inject(ScreenActionsService);

  /** Atalhos da tela (padrão de cadastro): mesma ação do CTA "+ Convidar pessoa". */
  constructor() {
    effect(onCleanup => {
      onCleanup(this.screenActions.registerContext(TEAM_CONTEXT));
    });
    effect(onCleanup => {
      onCleanup(this.screenActions.register([this.inviteAction()]));
    });
  }

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  async load(): Promise<void> {
    this.status.set('loading');
    try {
      this.members.set(await this.api.listTeam());
      this.status.set('ready');
    } catch (failure) {
      this.errorKind.set(stateKindOfError(failure));
      this.status.set('error');
    }
  }

  /** "+ Convidar pessoa": abre o cadastro conversacional no painel lateral (100%, logo da IA, texto digitado). */
  openInvite(): void {
    this.assistant.openAction(this.inviteAction());
  }

  open(member: TeamMember): void {
    if (member.usuarioId !== null) {
      void this.router.navigate(['/team', member.usuarioId]);
    }
  }

  roleLabel(member: TeamMember): string {
    return ROLE_LABELS[member.papel];
  }

  statusLabel(member: TeamMember): string {
    return STATUS_LABELS[member.situacao];
  }

  hospitalsLabel(member: TeamMember): string {
    const total = member.hospitais.length;

    return total === 0 ? '—' : String(total);
  }

  /** Coluna "Último acesso": convidados mostram a data do convite; os demais, o último acesso (Hoje, Ontem ou dd/MM). */
  lastAccessLabel(member: TeamMember): string {
    if (member.situacao === 'CONVIDADO') {
      return member.convidadoEm ? `Convite enviado em ${formatDay(new Date(member.convidadoEm))}` : '—';
    }

    return member.ultimoAcesso ? formatMoment(new Date(member.ultimoAcesso), new Date()) : '—';
  }

  async resend(member: TeamMember): Promise<void> {
    if (member.conviteId !== null) {
      await this.run(() => this.api.resendInvite(member.conviteId as number));
    }
  }

  async cancel(member: TeamMember): Promise<void> {
    if (member.conviteId !== null) {
      await this.run(() => this.api.cancelInvite(member.conviteId as number));
    }
  }

  subtitle(): string {
    const people = this.members().length;
    const pending = this.pendingInvites();

    const invites = pending > 0 ? ` · ${plural(pending, 'convite pendente', 'convites pendentes')}` : '';

    return plural(people, 'pessoa', 'pessoas') + invites;
  }

  private async run(action: () => Promise<unknown>): Promise<void> {
    this.actionError.set(null);
    try {
      await action();
      await this.load();
    } catch {
      this.actionError.set('Não foi possível concluir a ação. Tente novamente.');
    }
  }

  private inviteAction(): ScreenAction {
    return {
      editor: {
        component: InviteEditorComponent,
        description:
          'Informe o e-mail e o papel da pessoa e, quando não for administrador, os hospitais em que ela vai atuar. ' +
          'Quem ainda não tem conta recebe um link válido por 7 dias.',
        inputs: { invited: (): void => void this.load() },
        title: 'Convidar pessoa',
      },
      id: 'invite-person',
      label: 'Convidar pessoa',
    };
  }
}
