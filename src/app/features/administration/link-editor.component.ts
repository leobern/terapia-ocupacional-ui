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

import { AiAssistantService } from '../../shared/services/ai-assistant.service';
import {
  AssistantEditorController,
  type EditorAction,
} from '../../shared/services/assistant-editor-controller.service';
import { actionErrorText, AdminHospital } from './administration.models';
import { AdministrationApi } from './administration-api';

/**
 * Adicionar hospital à pessoa (Figma Equipe · Desktop · 6) no painel lateral conversacional (Thiago, 2026-11-28):
 * escolha do hospital ainda sem vínculo e, para o ADMIN, o papel no hospital. "Adicionar" é o chip principal.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-link-editor',
  styleUrl: './link-editor.component.scss',
  templateUrl: './link-editor.component.html',
})
export class LinkEditorComponent implements OnInit {
  readonly personId = input.required<number>();
  /** Hospitais em que a pessoa já tem vínculo (não aparecem na lista). */
  readonly linkedHospitalIds = input<readonly number[]>([]);
  /** Só o administrador nomeia gestor de hospital. */
  readonly canAppointManager = input(false);
  /** Chamado depois de adicionar, para a tela recarregar. */
  readonly linked = input<(() => void) | null>(null);

  protected readonly hospitals = signal<readonly AdminHospital[]>([]);
  protected readonly hospitalId = signal<number | null>(null);
  protected readonly hospitalRole = signal<'PROFISSIONAL' | 'GESTOR'>('PROFISSIONAL');
  protected readonly error = signal<string | null>(null);

  private readonly api = inject(AdministrationApi);
  private readonly assistant = inject(AiAssistantService);
  private readonly editor = inject(AssistantEditorController);

  constructor() {
    effect(onCleanup => {
      // O atalho verde só aparece depois de escolher o hospital (Thiago, 2026-12-07).
      const actions = computed<readonly EditorAction[]>(() =>
        this.hospitalId() === null ? [] : [{ finish: true, id: 'add', label: 'Adicionar' }],
      );

      onCleanup(
        this.editor.attach({
          actions,
          placeholder: 'Escreva a sua mensagem',
          run: (): void => void this.add(),
        }),
      );
    });
  }

  async ngOnInit(): Promise<void> {
    try {
      const have = new Set(this.linkedHospitalIds());

      this.hospitals.set((await this.api.listHospitals()).filter(h => h.ativo && !have.has(h.id)));
    } catch {
      this.error.set('Não foi possível carregar os hospitais.');
    }
  }

  protected async add(): Promise<void> {
    const hospitalId = this.hospitalId();

    if (hospitalId === null) {
      this.error.set('Escolha um hospital.');

      return;
    }
    this.error.set(null);
    try {
      await this.api.link(this.personId(), hospitalId, this.hospitalRole());
      this.linked()?.();
      this.assistant.closePanel();
    } catch (error) {
      this.error.set(actionErrorText(error));
    }
  }
}
