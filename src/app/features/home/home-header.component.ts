import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';

import { UserAvatarComponent } from '../../shared/components/user-avatar/user-avatar.component';
import { NOW, ProfessionalProfileReader } from './professional-profile';

const DATE_FORMAT = new Intl.DateTimeFormat('pt-BR', {
  day: 'numeric',
  month: 'long',
  weekday: 'long',
  year: 'numeric',
});

/** Cabeçalho da Home: foto/avatar e nome do profissional e a data por extenso. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [UserAvatarComponent],
  selector: 'app-home-header',
  styleUrl: './home-header.component.scss',
  templateUrl: './home-header.component.html',
})
export class HomeHeaderComponent {
  readonly reader = inject(ProfessionalProfileReader);
  readonly profile = this.reader.read();
  readonly name = computed(() => this.reader.read().name);
  readonly now = inject(NOW);
  readonly date = computed(() => DATE_FORMAT.format(this.now()));
}
