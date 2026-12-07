import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  type OnInit,
  signal,
} from '@angular/core';

import { Role, SessionRoleReader } from '../../shared/auth/session-role';
import { FieldCardComponent } from '../../shared/components/field-card/field-card.component';
import { AiAssistantService } from '../../shared/services/ai-assistant.service';
import {
  AssistantEditorController,
  type EditorAction,
} from '../../shared/services/assistant-editor-controller.service';
import { AdminHospital, InviteResult, ROLE_LABELS, UserRole } from './administration.models';
import { AdministrationApi } from './administration-api';

/** E-mail simples: um `@`, sem espaços e com ponto no domínio. */
function isEmail(value: string): boolean {
  const parts = value.split('@');

  return parts.length === 2 && parts[0] !== '' && parts[1].includes('.') && !value.includes(' ');
}

/**
 * Convidar pessoa (Figma Equipe · Desktop · 3 e 4) no painel lateral conversacional (Thiago, 2026-11-28): e-mail, papel
 * e hospitais em cards (o Administrador acessa todos e dispensa os hospitais). As ações ("Enviar convite", depois
 * "Convidar outra pessoa" e "Concluir") são chips acima do campo de mensagem. Quem já tem conta ganha só o vínculo;
 * quem não tem recebe um link de uso único (7 dias) que pode copiar.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FieldCardComponent],
  selector: 'app-invite-editor',
  styleUrl: './invite-editor.component.scss',
  templateUrl: './invite-editor.component.html',
})
export class InviteEditorComponent implements OnInit {
  /** Chamado quando o convite é criado, para a lista recarregar. */
  readonly invited = input<(() => void) | null>(null);

  protected readonly email = signal('');
  protected readonly role = signal<UserRole>('TERAPEUTA');
  protected readonly selected = signal<readonly number[]>([]);
  protected readonly hospitals = signal<readonly AdminHospital[]>([]);
  protected readonly submitting = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly result = signal<InviteResult | null>(null);
  protected readonly copied = signal(false);

  protected readonly roles = computed<readonly { readonly key: UserRole; readonly label: string }[]>(() =>
    (Object.keys(ROLE_LABELS) as UserRole[])
      .filter(key => this.isAdmin || (key !== 'ADMIN' && key !== 'GESTOR'))
      .map(key => ({ key, label: ROLE_LABELS[key] })),
  );
  /** Administrador acessa todos os hospitais: não há o que escolher. */
  protected readonly needsHospitals = computed(() => this.role() !== 'ADMIN');

  private readonly api = inject(AdministrationApi);
  private readonly assistant = inject(AiAssistantService);
  private readonly editor = inject(AssistantEditorController);
  private readonly isAdmin = inject(SessionRoleReader).read() === Role.ADMIN;

  constructor() {
    effect(onCleanup => {
      const actions = computed<readonly EditorAction[]>(() => {
        if (this.result()) {
          return [
            { id: 'another', label: 'Convidar outra pessoa' },
            { id: 'close', label: 'Concluir', primary: true },
          ];
        }

        // O atalho verde só aparece com algum dado informado (Thiago, 2026-12-07).
        return this.email().trim() === '' ? [] : [{ finish: true, id: 'submit', label: 'Enviar convite' }];
      });

      onCleanup(
        this.editor.attach({
          actions,
          placeholder: 'Escreva a sua mensagem',
          run: (id): void => {
            if (id === 'submit') {
              void this.submit();
            } else if (id === 'another') {
              this.reset();
            } else {
              this.assistant.closePanel();
            }
          },
        }),
      );
    });
  }

  async ngOnInit(): Promise<void> {
    await this.loadHospitals();
  }

  protected onEmail(value: string): void {
    this.email.set(value);
    this.error.set(null);
  }

  protected toggle(id: number): void {
    this.selected.update(list => (list.includes(id) ? list.filter(x => x !== id) : [...list, id]));
  }

  protected async copy(): Promise<void> {
    const link = this.result()?.link;

    if (link) {
      await navigator.clipboard.writeText(link);
      this.copied.set(true);
    }
  }

  protected async submit(): Promise<void> {
    if (this.submitting()) {
      return;
    }
    if (!isEmail(this.email().trim())) {
      this.error.set('Informe um e-mail válido.');

      return;
    }
    if (this.needsHospitals() && this.selected().length === 0) {
      this.error.set('Escolha ao menos um hospital.');

      return;
    }
    this.submitting.set(true);
    this.error.set(null);
    try {
      this.result.set(
        await this.api.invite({
          email: this.email().trim(),
          // O administrador acessa todos os hospitais: não leva vínculo.
          hospitalIds: this.needsHospitals() ? this.selected() : [],
          papel: this.role(),
          papelHospital: this.role() === 'GESTOR' ? 'GESTOR' : 'PROFISSIONAL',
        }),
      );
      this.invited()?.();
    } catch (error) {
      this.error.set(this.messageOf(error));
    } finally {
      this.submitting.set(false);
    }
  }

  private reset(): void {
    this.email.set('');
    this.role.set('TERAPEUTA');
    this.selected.set([]);
    this.result.set(null);
    this.error.set(null);
    this.copied.set(false);
  }

  private async loadHospitals(): Promise<void> {
    try {
      this.hospitals.set((await this.api.listHospitals()).filter(h => h.ativo));
    } catch {
      this.error.set('Não foi possível carregar os hospitais.');
    }
  }

  private messageOf(error: unknown): string {
    const status = (error as { status?: number }).status;

    if (status === 409) {
      return 'Já existe um convite pendente para este e-mail. Reenvie ou cancele pela lista.';
    }

    return status === 403
      ? 'Você não pode convidar neste hospital ou com este papel.'
      : 'Não foi possível enviar o convite. Tente novamente.';
  }
}
