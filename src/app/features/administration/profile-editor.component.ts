import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';

import { UserAvatarComponent } from '../../shared/components/user-avatar/user-avatar.component';
import { AiAssistantService } from '../../shared/services/ai-assistant.service';
import {
  AssistantEditorController,
  type EditorAction,
} from '../../shared/services/assistant-editor-controller.service';
import { ProfileNameService } from '../../shared/services/profile-name.service';
import { UserPhotoService } from '../../shared/services/user-photo.service';
import { AdministrationApi } from './administration-api';

/** Dados que o editor precisa para editar o perfil (subconjunto da tela de detalhe). */
export interface EditableProfile {
  readonly id: number;
  readonly name: string;
  readonly specialty: string | null;
  readonly phone: string | null;
  readonly registry: string | null;
  readonly hasPhoto: boolean;
}

/**
 * Editar o meu perfil no painel lateral conversacional (Thiago, 2026-11-28): nome, especialidade, telefone, registro
 * profissional e foto (JPEG, PNG ou WebP, até 2 MB). "Salvar" é o chip principal acima do campo de mensagem.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [UserAvatarComponent],
  selector: 'app-profile-editor',
  styleUrl: './profile-editor.component.scss',
  templateUrl: './profile-editor.component.html',
})
export class ProfileEditorComponent {
  readonly profile = input<EditableProfile | null>(null);
  /** Chamado depois de salvar, para a tela recarregar. */
  readonly saved = input<(() => void) | null>(null);

  readonly name = signal('');
  readonly specialty = signal('');
  readonly phone = signal('');
  readonly registry = signal('');
  readonly error = signal<string | null>(null);
  readonly saving = signal(false);
  readonly hasPhoto = signal(false);

  private readonly api = inject(AdministrationApi);
  private readonly photos = inject(UserPhotoService);
  private readonly profileName = inject(ProfileNameService);
  private readonly assistant = inject(AiAssistantService);
  private readonly editor = inject(AssistantEditorController);
  private seeded = false;

  constructor() {
    effect(() => {
      const current = this.profile();

      if (!this.seeded && current) {
        this.seeded = true;
        this.name.set(current.name);
        this.specialty.set(current.specialty ?? '');
        this.phone.set(current.phone ?? '');
        this.registry.set(current.registry ?? '');
        this.hasPhoto.set(current.hasPhoto);
        this.error.set(null);
      }
    });
    effect(onCleanup => {
      // O atalho verde só aparece quando algum campo foi alterado.
      const actions = computed<readonly EditorAction[]>(() => {
        const current = this.profile();
        const changed =
          this.name() !== (current?.name ?? '') ||
          this.specialty() !== (current?.specialty ?? '') ||
          this.phone() !== (current?.phone ?? '') ||
          this.registry() !== (current?.registry ?? '');

        return changed ? [{ finish: true, id: 'save', label: 'Salvar perfil' }] : [];
      });

      onCleanup(
        this.editor.attach({
          actions,
          placeholder: 'Escreva a sua mensagem',
          run: (): void => void this.save(),
        }),
      );
    });
  }

  id(): number | null {
    return this.profile()?.id ?? null;
  }

  onText(target: 'name' | 'specialty' | 'phone' | 'registry', event: Event): void {
    this[target].set((event.target as HTMLInputElement).value);
  }

  async onFile(event: Event): Promise<void> {
    const field = event.target as HTMLInputElement;
    const file = field.files?.[0];

    if (!file) {
      return;
    }
    const problem = this.photos.validate(file);

    if (problem) {
      this.error.set(problem);

      return;
    }
    this.error.set(null);
    try {
      await this.photos.upload(file);
      this.hasPhoto.set(true);
    } catch {
      this.error.set('Não foi possível enviar a foto. Tente novamente.');
    } finally {
      field.value = '';
    }
  }

  async removePhoto(): Promise<void> {
    try {
      await this.photos.remove();
      this.hasPhoto.set(false);
    } catch {
      this.error.set('Não foi possível remover a foto.');
    }
  }

  async save(): Promise<void> {
    if (this.name().trim() === '') {
      this.error.set('Informe o seu nome.');

      return;
    }
    this.saving.set(true);
    this.error.set(null);
    try {
      await this.api.saveProfile({
        especialidade: this.specialty(),
        nomeCompleto: this.name(),
        registroProfissional: this.registry(),
        telefone: this.phone(),
      });
      this.profileName.name.set(this.name().trim());
      this.saved()?.();
      this.assistant.closePanel();
    } catch {
      this.error.set('Não foi possível salvar. Tente novamente.');
    } finally {
      this.saving.set(false);
    }
  }
}
