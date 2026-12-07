import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';

import { MeasureBadge, MeasureChartComponent, MeasurePoint } from '../charts/measure-chart.component';
import { type MeasureChartView } from '../measures-view';
import {
  ClinicalAssessment,
  clinicalStatus,
  deviceLabel,
  StatusTone,
  tnLabel,
  withFixedItems,
} from './clinical-assessment.models';
import { ClinicalAssessmentSource } from './clinical-assessment-source';
import { clinicalItemTrend, numericValue } from './clinical-item-trend';
import { decodeGlim, GLIM_CRITERIA, GLIM_TITLE, type GlimAnswers } from './glim-criteria';

interface Tile {
  readonly id: string;
  /** GLIM com os critérios respondidos: ao tocar abre o resultado consolidado, não um gráfico. */
  readonly glim?: GlimAnswers;
  /** Progressão do valor (gráfico ao tocar no card); vazia para tipo de TN, dispositivo e itens sem número. */
  readonly trend: readonly MeasurePoint[];
  readonly label: string;
  readonly value: string;
  readonly unit: string;
  readonly status: { readonly label: string; readonly tone: StatusTone } | null;
  /** Peso e IMC: dados já formatados do gráfico (selo, referência, faixa ideal); os demais montam o seu da série. */
  readonly chart: MeasureChartView | null;
  /** NRS-2002, GLIM e SARC-F sem valor: viram atalho tracejado para cadastrar o dado. */
}

const storageKey = (patientId: string): string => `conductia:clinical-open:${patientId}`;

/** Cards que o usuário deixou abertos neste paciente (o navegador pode bloquear o armazenamento: vira lista vazia). */
function readRemembered(patientId: string): string[] {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(storageKey(patientId)) ?? '[]');

    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function writeRemembered(patientId: string, ids: readonly string[]): void {
  try {
    window.localStorage.setItem(storageKey(patientId), JSON.stringify(ids));
  } catch {
    // sem armazenamento: só não lembra
  }
}

const decimal = (value: number): string => value.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

/**
 * Cards da avaliação clínica no Hub (Figma 4608:4995 — NRS, SARC-F, panturrilha...): tipo de TN, dispositivo e os itens
 * livres cadastrados pelo editor, cada um com valor, unidade e status em texto (ponto de cor + rótulo).
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MeasureChartComponent],
  selector: 'app-clinical-tiles',
  styleUrl: './clinical-tiles.component.scss',
  templateUrl: './clinical-tiles.component.html',
})
export class ClinicalTilesComponent {
  readonly patientId = input.required<string>();
  /** Muda quando o editor salva: a avaliação é lida de novo. */
  readonly refreshKey = input(0);
  /** Gráficos de Peso e IMC (da avaliação clínica); entram logo depois de Tipo de TN e Dispositivo. */
  readonly weight = input<MeasureChartView | null>(null);
  readonly bmi = input<MeasureChartView | null>(null);

  protected readonly assessment = signal<ClinicalAssessment | null>(null);
  protected readonly tiles = computed<readonly Tile[]>(() => {
    const a = this.assessment();

    if (a === null) {
      return [];
    }

    const measure = (id: string, label: string, unit: string, chart: MeasureChartView | null): Tile[] =>
      chart === null
        ? []
        : [
            {
              chart,
              id,
              label,
              status: null,
              trend: chart.series,
              unit,
              value: decimal(chart.series[chart.series.length - 1].value),
            },
          ];

    // Ordem do Figma (4608:4845): Tipo de TN e Dispositivo, Peso, IMC e, depois, os demais itens.
    return [
      {
        chart: null,
        id: 'tn',
        label: 'Tipo de TN',
        status: null,
        trend: [],
        unit: tnLabel(a.tnType),
        value: a.tnType,
      },
      {
        chart: null,
        id: 'device',
        label: 'Dispositivo',
        status: null,
        trend: [],
        // "Não tem" (NONE) aparece por extenso, sem a legenda pequena.
        unit: a.device === 'NONE' ? '' : deviceLabel(a.device),
        value: a.device === 'NONE' ? 'Não tem' : a.device,
      },
      ...measure('weight', 'Peso', 'kg', this.weight()),
      ...measure('bmi', 'IMC', 'kg/m²', this.bmi()),
      ...withFixedItems(a.items).map(i => {
        const glim = i.title === GLIM_TITLE ? decodeGlim(i.unit) : null;

        return {
          chart: null,
          ...(glim ? { glim } : {}),
          id: i.id,
          label: i.title,
          status: clinicalStatus(i),
          trend: glim ? [] : (this.trends()[i.id] ?? []),
          unit: glim ? '' : i.unit,
          value: i.value,
        };
      }),
      // Estado vazio (Thiago, 2026-12-07): item sem valor não aparece; quando for informado, o card surge.
    ].filter(tile => tile.value.trim() !== '');
  });

  /**
   * Cards abertos (com o gráfico de progressão). O Peso sempre abre ao entrar na tela (pode ser fechado depois); os
   * demais voltam abertos se o usuário os deixou assim da última vez neste paciente (Thiago, 2026-11-29).
   */
  protected readonly glimCriteria = GLIM_CRITERIA;
  protected readonly opened = signal<ReadonlySet<string>>(new Set());

  /** Progressão real de cada item (id → pontos), lida do histórico gravado; vazia até carregar. */
  private readonly trends = signal<Readonly<Record<string, readonly MeasurePoint[]>>>({});

  private readonly source = inject(ClinicalAssessmentSource);
  private token = 0;

  constructor() {
    effect(() => {
      const id = this.patientId();

      this.refreshKey();
      untracked(() => void this.load(id));
    });
    effect(() => {
      const id = this.patientId();

      untracked(() => this.opened.set(new Set(readRemembered(id))));
    });
  }

  protected isOpen(id: string): boolean {
    return this.opened().has(id);
  }

  protected toggle(tile: Tile): void {
    // O botão só existe em card com gráfico e fechado: tocar sempre abre (fechar é pelo X do gráfico).
    this.opened.update(set => new Set(set).add(tile.id));
    this.remember();
  }

  protected close(id: string): void {
    this.opened.update(set => {
      const next = new Set(set);

      next.delete(id);

      return next;
    });
    this.remember();
  }

  /** Selo de variação da série: do primeiro ao último valor. */
  protected badge(trend: readonly MeasurePoint[]): MeasureBadge {
    const first = trend[0];
    const last = trend[trend.length - 1];
    const delta = Math.round((last.value - first.value) * 10) / 10;

    if (delta === 0) {
      return { icon: 'check', text: `Estável desde ${first.label}` };
    }

    return {
      icon: delta > 0 ? 'arrow-up' : 'arrow-down',
      text: `${delta > 0 ? '+' : ''}${String(delta).replace('.', ',')} desde ${first.label}`,
    };
  }

  protected decimals(trend: readonly MeasurePoint[]): number {
    return trend.every(p => Number.isInteger(p.value)) ? 0 : 1;
  }

  /** Guarda no navegador quais cards ficaram abertos neste paciente (nenhum abre sozinho; o Peso segue a mesma regra dos demais). */
  private remember(): void {
    writeRemembered(this.patientId(), [...this.opened()]);
  }

  private async load(patientId: string): Promise<void> {
    const token = ++this.token;

    try {
      const a = await this.source.load(patientId);

      if (token === this.token) {
        this.assessment.set(a);
        void this.loadTrends(patientId, a, token);
      }
    } catch {
      // mantém o que já está na tela
    }
  }

  /** Busca o histórico real dos itens com valor numérico; falha em um item só deixa o card sem gráfico. */
  private async loadTrends(patientId: string, a: ClinicalAssessment, token: number): Promise<void> {
    const entries = await Promise.all(
      withFixedItems(a.items)
        .filter(i => numericValue(i.value) !== null)
        .map(async (i): Promise<readonly [string, readonly MeasurePoint[]]> => {
          try {
            return [i.id, clinicalItemTrend(await this.source.history(patientId, i.id))];
          } catch {
            return [i.id, []];
          }
        }),
    );

    if (token === this.token) {
      this.trends.set(Object.fromEntries(entries));
    }
  }
}
