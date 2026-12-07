import { ChangeDetectionStrategy, Component, effect, inject, input, output, signal, untracked } from '@angular/core';

import { EmptyCardComponent } from '../../../shared/components/empty-card/empty-card.component';
import { UserAvatarComponent } from '../../../shared/components/user-avatar/user-avatar.component';
import { PhIconComponent } from '../../../shared/icons/ph-icon/ph-icon.component';
import { NOW } from '../../home/professional-profile';
import { DailyEvolutionDay, DailyEvolutionSource } from '../daily-record/daily-evolution-source';
import {
  DailyEvolution,
  dayKey,
  reevaluationStatus,
  registeredAt,
  shortDate,
} from '../daily-record/daily-record.models';

type LoadState = 'loading' | 'ready' | 'error';

export const EVOLUTIONS_EMPTY_TEXT = 'Nenhuma evolução registrada neste dia.';
export const EVOLUTIONS_INVITE_TEXT = 'Toque aqui e insira a evolução.';
export const EVOLUTIONS_LOAD_FAILED_HINT = 'Não foi possível carregar a evolução. Tente novamente em instantes.';

interface EvolutionEntry {
  readonly key: string;
  readonly date: Date;
  readonly registered: string;
  readonly evolution: DailyEvolution;
  readonly items: readonly {
    readonly id: string;
    readonly name: string;
    readonly lastAssessed: string;
    readonly status: ReturnType<typeof reevaluationStatus>;
  }[];
}

/**
 * Seção "Evoluções" do Hub (Figma v2/NotificationThread, State=pendencias): mostra **um único card**, a evolução do dia
 * escolhido na faixa de datas (Thiago, 2026-11-28). Outras evoluções aparecem ao trocar o dia. O card traz os itens a
 * reavaliar ("Avaliar") e o selo de prazo ou "Vencida".
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [UserAvatarComponent, EmptyCardComponent, PhIconComponent],
  selector: 'app-patient-evolutions',
  styleUrl: './patient-evolutions.component.scss',
  templateUrl: './patient-evolutions.component.html',
})
export class PatientEvolutionsComponent {
  readonly patientId = input.required<string>();
  /** Dia escolhido na faixa de datas. */
  readonly day = input.required<Date>();
  /** Muda quando o Registro diário grava: as evoluções são lidas de novo. */
  readonly refreshKey = input(0);
  /** Dia anterior: o card só informa que não há registro, sem convidar a cadastrar. */
  readonly readOnly = input(false);
  /** Tocou no estado vazio para registrar a evolução do dia. */
  readonly create = output();

  protected readonly state = signal<LoadState>('loading');
  protected readonly entries = signal<readonly EvolutionEntry[]>([]);
  protected readonly emptyText = EVOLUTIONS_EMPTY_TEXT;
  protected readonly inviteText = EVOLUTIONS_INVITE_TEXT;
  protected readonly loadFailedHint = EVOLUTIONS_LOAD_FAILED_HINT;

  private readonly source = inject(DailyEvolutionSource);
  private readonly clock = inject(NOW);
  private token = 0;

  constructor() {
    effect(() => {
      const id = this.patientId();
      const date = this.day();

      this.refreshKey();
      untracked(() => void this.load(id, date));
    });
  }

  private async load(patientId: string, chosen: Date): Promise<void> {
    const token = ++this.token;
    const now = this.clock();
    const days = [{ date: chosen, key: dayKey(chosen) }];

    this.state.set('loading');
    let found: readonly DailyEvolutionDay[];

    try {
      found = await this.source.list(
        patientId,
        days.map(d => d.key),
      );
    } catch {
      if (token === this.token) {
        this.entries.set([]);
        this.state.set('error');
      }

      return;
    }
    if (token !== this.token) {
      return;
    }
    const list: EvolutionEntry[] = [];

    for (const { day, evolution } of found) {
      const date = days.find(d => d.key === day)?.date;

      if (date !== undefined) {
        list.push({
          date,
          evolution,
          items: (evolution.reevaluations ?? []).map(item => ({
            id: item.id,
            lastAssessed: shortDate(evolution.at),
            name: item.name,
            status: reevaluationStatus(item.dueAt, now),
          })),
          key: day,
          registered: registeredAt(evolution.at),
        });
      }
    }
    this.entries.set(list);
    this.state.set('ready');
  }
}
