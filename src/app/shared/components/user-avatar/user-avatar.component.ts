import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';

import { ProfessionalProfileReader } from '../../../features/home/professional-profile';
import { UserPhotoService } from '../../services/user-photo.service';
import { AvatarComponent, AvatarSize } from '../avatar/avatar.component';

/**
 * Avatar de uma pessoa da equipe: foto baixada com a sessão (se existir) ou iniciais. Sem `userId`, se o nome é o do
 * profissional logado, usa a foto dele: assim a foto trocada no perfil vale em todo o sistema (Thiago, 2026-12-07).
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AvatarComponent],
  selector: 'app-user-avatar',
  template: `<app-avatar [size]="size()" [type]="url() ? 'photo' : 'user'" [imageUrl]="url() ?? ''" [name]="name()" />`,
})
export class UserAvatarComponent {
  readonly userId = input<number | null>(null);
  readonly name = input<string>('');
  /** Nome completo para reconhecer o profissional logado quando `name` é só o de exibição (ex.: sem "Dr."). */
  readonly photoName = input<string>('');
  /** `false` evita a requisição quando já se sabe que não há foto. */
  readonly hasPhoto = input<boolean>(true);
  readonly size = input<AvatarSize>('medium');

  protected readonly url = signal<string | null>(null);

  private readonly photos = inject(UserPhotoService);
  private readonly me = inject(ProfessionalProfileReader, { optional: true });
  private readonly ownId = computed(() => {
    const profile = this.me?.read();

    return profile?.id !== undefined && profile.name.trim() === (this.photoName() || this.name()).trim()
      ? profile.id
      : null;
  });

  constructor() {
    effect(onCleanup => {
      const id = this.userId() ?? this.ownId();
      const wanted = this.hasPhoto();
      let alive = true;

      this.photos.version();
      if (id === null || !wanted) {
        this.url.set(null);

        return;
      }
      void this.photos.url(id).then(value => {
        if (alive) {
          this.url.set(value);
        }
      });
      onCleanup(() => {
        alive = false;
      });
    });
  }
}
