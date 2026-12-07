import { ChangeDetectionStrategy, Component, inject, type OnInit, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';

import { ButtonComponent } from '../../shared/components/button/button.component';
import { PageContainerComponent } from '../../shared/components/page-container/page-container.component';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { type StateKind, stateKindOfError } from '../../shared/components/state-message/state-kind';
import { StateMessageComponent } from '../../shared/components/state-message/state-message.component';
import { PhIconComponent } from '../../shared/icons/ph-icon/ph-icon.component';
import { UnreadNotificationsReader } from '../home/unread-notifications-reader';
import { ACCESS_BLOCKED_PARAM, ACCESS_BLOCKED_VALUE } from './approved-hospital-link.guard';
import { HOSPITAL_LINK_STATUS_VIEW, HospitalLink } from './hospital-links.models';
import { HospitalLinksSource } from './hospital-links-source';

type LoadStatus = 'loading' | 'ready' | 'error';

/** Destino do botão de solicitar acesso (US-001-2-01; placeholder até a tela existir). */
export const REQUEST_HOSPITAL_LINK_URL = '/hospital-links/request';

/**
 * Tela de vínculos com hospitais (US-001-2-02). Sem desenho no Figma: montada só com
 * componentes do design system (desenho do agente, pendente de aprovação).
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ButtonComponent, PageContainerComponent, PageHeaderComponent, PhIconComponent, StateMessageComponent],
  selector: 'app-hospital-links',
  styleUrl: './hospital-links.component.scss',
  templateUrl: './hospital-links.component.html',
})
export class HospitalLinksComponent implements OnInit {
  protected readonly status = signal<LoadStatus>('loading');
  /** Tipo do erro de tela, decidido pelo status da falha. */
  protected readonly errorKind = signal<StateKind>('error');
  protected readonly links = signal<readonly HospitalLink[]>([]);
  protected readonly unreadCount = signal(0);
  protected readonly statusView = HOSPITAL_LINK_STATUS_VIEW;

  /** Aviso só no redirecionamento do Painel Metabólico, não numa visita normal (RN03). */
  protected readonly accessBlocked =
    inject(ActivatedRoute).snapshot.queryParamMap.get(ACCESS_BLOCKED_PARAM) === ACCESS_BLOCKED_VALUE;

  private readonly source = inject(HospitalLinksSource);
  private readonly router = inject(Router);
  private readonly unread = inject(UnreadNotificationsReader);

  ngOnInit(): void {
    void this.load();
    void this.unread.countUnread().then(count => this.unreadCount.set(count));
  }

  protected async load(): Promise<void> {
    this.status.set('loading');
    try {
      this.links.set((await this.source.list()).items);
      this.status.set('ready');
    } catch (failure) {
      this.errorKind.set(stateKindOfError(failure));
      this.status.set('error');
    }
  }

  protected requestAccess(): void {
    void this.router.navigateByUrl(REQUEST_HOSPITAL_LINK_URL);
  }

  protected bellLabel(): string {
    const count = this.unreadCount();

    return count > 0 ? `Notificações, ${count} não lidas` : 'Notificações';
  }

  protected openNotifications(): void {
    void this.router.navigate(['/notifications']);
  }
}
