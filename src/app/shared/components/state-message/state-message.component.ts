import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { PhIconComponent } from '../../icons/ph-icon/ph-icon.component';
import { ButtonComponent } from '../button/button.component';
import { type StateKind } from './state-kind';

export type StateLayout = 'page' | 'card' | 'inline';

interface StateDefaults {
  readonly icon: string;
  readonly title: string;
  readonly text: string;
  readonly action: string;
  readonly outlined: boolean;
}

const DEFAULTS: Readonly<Record<StateKind, StateDefaults>> = {
  empty: { action: '', icon: 'tray', outlined: false, text: '', title: 'Nada por aqui ainda' },
  error: {
    action: 'Tentar novamente',
    icon: 'warning-diamond',
    outlined: false,
    text: 'Tente novamente em alguns instantes.',
    title: 'Não foi possível carregar',
  },
  forbidden: {
    action: '',
    icon: 'lock',
    outlined: false,
    text: 'Seu perfil não tem permissão para ver estes dados. Peça acesso a um gestor.',
    title: 'Sem acesso',
  },
  notfound: {
    action: 'Voltar',
    icon: 'info',
    outlined: true,
    text: 'Ele pode ter sido removido ou você não tem acesso.',
    title: 'Não encontrado',
  },
  offline: {
    action: 'Tentar novamente',
    icon: 'wifi-x',
    outlined: false,
    text: 'Verifique sua internet e tente novamente.',
    title: 'Sem conexão',
  },
  search: {
    action: 'Limpar busca',
    icon: 'magnifying-glass',
    outlined: true,
    text: 'Confira a grafia ou tente outro termo.',
    title: 'Nenhum resultado encontrado',
  },
};

/**
 * Mensagem de estado de tela (Figma `v2/StateMessage`, seção 16): vazio, busca sem resultado, erro ao carregar, sem
 * conexão, sem acesso e não encontrado, em três layouts: `page` (no meio da área de conteúdo), `card` (card branco de
 * até 600px no lugar de uma lista ou tabela vazia) e `inline` (linha compacta dentro de uma seção). Anatomia única:
 * círculo de 96px com o ícone, título, texto e no máximo UMA ação (primária sólida; secundária outline). Toda tela usa
 * este componente; o texto troca só o substantivo (`subject` no erro, `title` no vazio, na busca e no não encontrado).
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ButtonComponent, PhIconComponent],
  selector: 'app-state-message',
  styleUrl: './state-message.component.scss',
  templateUrl: './state-message.component.html',
})
export class StateMessageComponent {
  readonly kind = input.required<StateKind>();
  readonly layout = input<StateLayout>('page');
  /** Substantivo do erro de carga: "os pacientes" → "Não foi possível carregar os pacientes". */
  readonly subject = input('');
  readonly title = input('');
  readonly text = input('');
  readonly icon = input('');
  /** Rótulo da ação; vazio usa o padrão do tipo (erro/offline: Tentar novamente; busca: Limpar busca; não encontrado: Voltar). */
  readonly actionLabel = input('');
  /** Esconde a ação mesmo quando o tipo tem uma (ex.: erro sem como tentar de novo). */
  readonly hideAction = input(false);
  readonly action = output();

  protected readonly view = computed(() => {
    const base = DEFAULTS[this.kind()];
    const subject = this.subject();

    const text = this.text() || base.text;
    const title = this.title() || (subject === '' ? base.title : `${base.title} ${subject}`);

    return {
      action: this.hideAction() ? '' : this.actionLabel() || base.action,
      icon: this.icon() || base.icon,
      /** Texto corrido do layout inline: "Título. Texto." (só o título quando não há texto). */
      line: text ? `${title}. ${text}` : title,
      outlined: base.outlined,
      text,
      title,
    };
  });
}
