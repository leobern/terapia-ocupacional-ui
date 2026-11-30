import { ChangeDetectionStrategy, Component, computed, effect, inject, type OnInit, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';

import { Role, SessionRoleReader } from '../../shared/auth/session-role';
import { BannerComponent } from '../../shared/components/banner/banner.component';
import { ButtonComponent } from '../../shared/components/button/button.component';
import { CardNotifyComponent } from '../../shared/components/card-notify/card-notify.component';
import { ConfirmDialogComponent } from '../../shared/components/confirm-dialog/confirm-dialog.component';
import { PageContainerComponent } from '../../shared/components/page-container/page-container.component';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { type StateKind, stateKindOfError } from '../../shared/components/state-message/state-kind';
import { StateMessageComponent } from '../../shared/components/state-message/state-message.component';
import { UserAvatarComponent } from '../../shared/components/user-avatar/user-avatar.component';
import { AiAssistantService } from '../../shared/services/ai-assistant.service';
import { type ScreenAction, ScreenActionsService } from '../../shared/services/screen-actions.service';
import { PERSON_CONTEXT } from '../../shared/services/screen-contexts';
import { UserPhotoService } from '../../shared/services/user-photo.service';
import {
  actionErrorText,
  Interaction,
  INTERACTION_LABELS,
  PersonStatus,
  plural,
  ROLE_LABELS,
  STATUS_LABELS,
  UserRole,
} from './administration.models';
import { AdministrationApi } from './administration-api';
import { LinkEditorComponent } from './link-editor.component';
import { PhotoSourceSheetComponent } from './photo-source-sheet.component';
import { ProfileEditorComponent } from './profile-editor.component';
import { RoleEditorComponent } from './role-editor.component';

type LoadStatus = 'loading' | 'ready' | 'error';

const DATE = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
const DATE_TIME = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  month: '2-digit',
});

function formatDate(value: string): string {
  return DATE.format(new Date(value));
}

function invitedByText(name: string | null, when: string | null): string | null {
  if (name === null) {
    return null;
  }

  return when === null ? name : `${name} · ${formatDate(when)}`;
}

function formatWhen(value: string): string {
  return DATE_TIME.format(new Date(value));
}

/** Uma linha de "Hospitais vinculados". */
interface LinkView {
  readonly hospitalId: number;
  readonly name: string;
  readonly address: string | null;
  readonly hospitalRole: string | null;
  readonly since: string | null;
}

/** Tudo que a tela mostra, venha do detalhe da equipe (ADMIN/GESTOR) ou do próprio perfil. */
interface PersonView {
  readonly id: number;
  readonly name: string;
  readonly email: string;
  readonly role: UserRole;
  readonly status: PersonStatus;
  readonly hasPhoto: boolean;
  readonly lastAccess: string | null;
  readonly invitedBy: string | null;
  readonly specialty: string | null;
  readonly phone: string | null;
  readonly registry: string | null;
  readonly links: readonly LinkView[];
}

type Confirm = { readonly kind: 'unlink'; readonly link: LinkView } | { readonly kind: 'deactivate' } | null;

/**
 * Detalhe da pessoa (Figma Equipe · Desktop · 2 e Mobile · 2): cabeçalho com avatar, dados, vínculos com hospitais
 * e "Últimas interações". A mesma tela é o PERFIL de cada usuário (`/profile`): a diferença é só quem edita. O
 * ADMIN/GESTOR vê só o que é público (RN-009); mensagens diretas entre duas pessoas nunca aparecem.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    BannerComponent,
    ButtonComponent,
    CardNotifyComponent,
    ConfirmDialogComponent,
    PageContainerComponent,
    PageHeaderComponent,
    PhotoSourceSheetComponent,
    StateMessageComponent,
    UserAvatarComponent,
  ],
  selector: 'app-person-detail',
  styleUrl: './person-detail.component.scss',
  templateUrl: './person-detail.component.html',
})
export class PersonDetailComponent implements OnInit {
  readonly status = signal<LoadStatus>('loading');
  readonly person = signal<PersonView | null>(null);
  readonly interactions = signal<readonly Interaction[]>([]);
  readonly photoUrl = signal<string | null>(null);
  /** Folha "tirar foto ou escolher da galeria", aberta ao tocar na própria foto. */
  readonly photoSheetOpen = signal(false);
  readonly confirm = signal<Confirm>(null);
  readonly error = signal<string | null>(null);
  /** Tipo do erro de tela da carga, decidido pelo status da falha. */
  readonly errorKind = signal<StateKind>('error');
  readonly roleLabels = ROLE_LABELS;
  readonly statusLabels = STATUS_LABELS;

  /** `/profile`: o próprio usuário (edita os dados; não administra vínculos). */
  readonly isSelf: boolean;
  readonly isAdmin = inject(SessionRoleReader).read() === Role.ADMIN;
  readonly canManage = computed(() => !this.isSelf);
  readonly confirmTitle = computed(() => {
    const current = this.confirm();

    if (current?.kind === 'unlink') {
      return `Remover do ${current.link.name}?`;
    }

    return `Desativar ${this.firstName()}?`;
  });
  readonly confirmMessage = computed(() =>
    this.confirm()?.kind === 'unlink'
      ? `${this.firstName()} perde o acesso a este hospital. O histórico clínico permanece e a ação fica registrada.`
      : `${this.firstName()} não poderá mais entrar e as sessões abertas serão encerradas. Nada é apagado e você pode reativar depois.`,
  );

  private readonly api = inject(AdministrationApi);
  private readonly router = inject(Router);
  private readonly assistant = inject(AiAssistantService);
  private readonly screenActions = inject(ScreenActionsService);
  private readonly photos = inject(UserPhotoService);
  private readonly routeId: number | null;

  constructor() {
    const route = inject(ActivatedRoute);

    this.isSelf = route.snapshot.data['self'] === true;
    this.routeId = Number(route.snapshot.paramMap.get('id')) || null;
    // Atalhos da tela (padrão de cadastro): as mesmas ações dos botões do cabeçalho e do card de vínculos.
    effect(onCleanup => {
      onCleanup(this.screenActions.registerContext(PERSON_CONTEXT));
    });
    effect(onCleanup => {
      const person = this.person();
      let actions: readonly ScreenAction[] = [];

      if (person !== null) {
        if (this.isSelf) {
          actions = [this.profileAction()];
        } else {
          actions = this.isAdmin ? [this.linkAction(), this.roleAction()] : [this.linkAction()];
        }
      }
      onCleanup(this.screenActions.register(actions));
    });
  }

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  async load(): Promise<void> {
    this.status.set('loading');
    try {
      if (this.isSelf) {
        const profile = await this.api.myProfile();

        this.person.set({
          email: profile.email,
          hasPhoto: profile.temFoto,
          id: profile.id,
          invitedBy: null,
          lastAccess: profile.ultimoAcesso,
          links: profile.hospitais.map(h => ({
            address: null,
            hospitalId: h.id,
            hospitalRole: null,
            name: h.nome,
            since: null,
          })),
          name: profile.nomeCompleto,
          phone: profile.telefone,
          registry: profile.registroProfissional,
          role: profile.papel,
          specialty: profile.especialidade,
          status: 'ATIVO',
        });
        this.interactions.set(await this.api.myInteractions());
      } else if (this.routeId !== null) {
        const detail = await this.api.personDetail(this.routeId);
        const member = detail.pessoa;

        this.person.set({
          email: member.email,
          hasPhoto: member.temFoto,
          id: this.routeId,
          invitedBy: invitedByText(member.convidadoPor, member.convidadoEm),
          lastAccess: member.ultimoAcesso,
          links: detail.vinculos.map(v => ({
            address: v.endereco,
            hospitalId: v.hospitalId,
            hospitalRole: v.papelHospital === 'GESTOR' ? 'Gestor' : 'Profissional',
            name: v.hospitalNome,
            since: v.desde,
          })),
          name: member.nome,
          phone: null,
          registry: null,
          role: member.papel,
          specialty: null,
          status: member.situacao,
        });
        this.interactions.set(await this.api.personInteractions(this.routeId));
      }
      await this.loadPhoto();
      this.status.set('ready');
    } catch (failure) {
      this.person.set(null);
      this.errorKind.set(stateKindOfError(failure));
      this.status.set('error');
    }
  }

  subtitleOf(view: PersonView): string {
    const hospitals = view.links.length;
    const parts = [
      ROLE_LABELS[view.role],
      plural(hospitals, 'hospital', 'hospitais'),
      view.lastAccess ? `último acesso ${formatWhen(view.lastAccess)}` : 'ainda sem acesso',
    ];

    return parts.join(' · ');
  }

  back(): void {
    void this.router.navigate([this.isSelf ? '/home' : '/team']);
  }

  firstName(): string {
    return (this.person()?.name ?? '').split(' ')[0];
  }

  kind(item: Interaction): string {
    return INTERACTION_LABELS[item.tipo];
  }

  when(item: Interaction): string {
    return item.quando ? formatWhen(item.quando) : '';
  }

  openInteraction(item: Interaction): void {
    void this.router.navigate(item.pacienteId !== null ? ['/patients', item.pacienteId] : ['/notifications']);
  }

  at(value: string): string {
    return formatWhen(value);
  }

  whenLink(value: string | null): string {
    return value ? formatDate(value) : '';
  }

  // ----- ações do ADMIN/GESTOR ---------------------------------------------------------------

  /** "Adicionar hospital": cadastro conversacional no painel lateral (100%, logo da IA, texto digitado, cards depois). */
  openLinkEditor(): void {
    this.error.set(null);
    this.assistant.openAction(this.linkAction());
  }

  openRoleEditor(): void {
    this.error.set(null);
    this.assistant.openAction(this.roleAction());
  }

  /** Foto escolhida na folha: valida, envia e recarrega a pessoa (o avatar se atualiza sozinho). */
  async onPhotoPicked(file: File): Promise<void> {
    const problem = this.photos.validate(file);

    this.photoSheetOpen.set(false);
    if (problem) {
      this.error.set(problem);

      return;
    }
    await this.run(() => this.photos.upload(file));
  }

  async onPhotoRemoved(): Promise<void> {
    this.photoSheetOpen.set(false);
    await this.run(() => this.photos.remove());
  }

  openProfileEditor(): void {
    this.assistant.openAction(this.profileAction());
  }

  async reactivate(): Promise<void> {
    const person = this.person();

    if (person !== null) {
      await this.run(() => this.api.reactivate(person.id));
    }
  }

  async confirmed(): Promise<void> {
    const current = this.confirm() as Confirm & object;
    const person = this.person() as PersonView;

    this.confirm.set(null);
    await this.run(() =>
      current.kind === 'unlink' ? this.api.unlink(person.id, current.link.hospitalId) : this.api.deactivate(person.id),
    );
  }

  private async run(action: () => Promise<unknown>): Promise<void> {
    this.error.set(null);
    try {
      await action();
      await this.load();
    } catch (error) {
      this.error.set(actionErrorText(error));
    }
  }

  private async loadPhoto(): Promise<void> {
    const person = this.person();

    this.photoUrl.set(person?.hasPhoto ? await this.photos.url(person.id) : null);
  }

  private linkAction(): ScreenAction {
    const person = this.person() as PersonView;

    return {
      editor: {
        component: LinkEditorComponent,
        description: `Escolha o hospital em que ${this.firstName()} vai atuar. O vínculo já nasce aprovado.`,
        inputs: {
          canAppointManager: this.isAdmin,
          linked: (): void => void this.load(),
          linkedHospitalIds: person.links.map(l => l.hospitalId),
          personId: person.id,
        },
        title: 'Adicionar hospital',
      },
      id: 'person-link',
      label: 'Adicionar hospital',
    };
  }

  private roleAction(): ScreenAction {
    const person = this.person() as PersonView;

    return {
      editor: {
        component: RoleEditorComponent,
        description: 'O papel define o que a pessoa pode ver e fazer no sistema.',
        inputs: { changed: (): void => void this.load(), currentRole: person.role, personId: person.id },
        title: 'Mudar papel',
      },
      id: 'person-role',
      label: 'Mudar papel',
    };
  }

  private profileAction(): ScreenAction {
    return {
      editor: {
        component: ProfileEditorComponent,
        description: 'Atualize os seus dados e a sua foto.',
        inputs: { profile: this.person(), saved: (): void => void this.load() },
        title: 'Editar perfil',
      },
      id: 'person-profile',
      label: 'Editar perfil',
    };
  }
}
