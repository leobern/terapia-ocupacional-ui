import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { BannerComponent } from '../../../shared/components/banner/banner.component';
import { formatNumber } from '../../patient-hub/plan/plan-targets';
import { DailyAdequacy, NutrientAdequacy } from './adequacy.models';

/** Faixa da barra (Thiago, 2026-11-29): de 50% para cima na cor do nutriente; 20–49 amarelo; 1–19 vermelho; 0 cinza. */
export type AdequacyTone = 'alert' | 'none' | 'ok' | 'warn';

export function adequacyTone(percent: number): AdequacyTone {
  if (percent >= 50) {
    return 'ok';
  }

  if (percent >= 20) {
    return 'warn';
  }

  return percent >= 1 ? 'alert' : 'none';
}

interface Row {
  readonly bar: number;
  readonly intake: string;
  readonly label: string;
  readonly percent: number;
  readonly text: string;
  readonly tone: AdequacyTone;
}

const UNAVAILABLE_HINTS = {
  'no-target': 'Defina as metas nutricionais para realizar a prescrição do paciente.',
  offline: 'Indisponível sem conexão.',
} as const;

export const NOTHING_RECORDED_HINT = 'Prescrição de hoje ainda não registrada.';

/**
 * Aporte do dia e % de adequação (Figma 4717-9855, "Aporte calórico/proteico"). Só exibe o resultado
 * já calculado por `DailyAdequacyService` (o mesmo do Painel Nutricional); não calcula nada.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BannerComponent],
  selector: 'app-adequacy-summary',
  styleUrl: './adequacy-summary.component.scss',
  templateUrl: './adequacy-summary.component.html',
})
export class AdequacySummaryComponent {
  /** O Hub mostra o aporte dentro do card "Prescrição ativa" e dispensa o título próprio. */
  readonly showTitle = input(true);
  readonly adequacy = input.required<DailyAdequacy>();

  protected readonly hint = computed(() => {
    const value = this.adequacy();

    if (value.status === 'unavailable') {
      return UNAVAILABLE_HINTS[value.reason];
    }

    // Estado vazio (Thiago, 2026-12-07): nada recebido registrado no dia não vira "0 kcal · 0% da meta".
    return value.calories.intake === 0 && value.protein.intake === 0 ? NOTHING_RECORDED_HINT : null;
  });

  protected readonly rows = computed<readonly Row[]>(() => {
    const value = this.adequacy();

    if (value.status === 'unavailable') {
      return [];
    }

    return [this.row('Aporte calórico', value.calories, 'kcal', 0), this.row('Aporte proteico', value.protein, 'g', 1)];
  });

  private row(label: string, n: NutrientAdequacy, unit: string, digits: number): Row {
    return {
      bar: Math.min(n.percent, 100),
      intake: `${formatNumber(n.intake, 0, digits)} ${unit}`,
      label,
      percent: n.percent,
      text: `${n.percent}% da meta (${formatNumber(n.target, 0, digits)} ${unit})`,
      tone: adequacyTone(n.percent),
    };
  }
}
