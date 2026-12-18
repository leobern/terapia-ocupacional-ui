import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, OnInit, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, ParamMap, Router } from '@angular/router';
import { map, of } from 'rxjs';

import { ClinicalParamsService } from '../../shared/clinical-rules/clinical-params.service';
import { ButtonComponent } from '../../shared/components/button/button.component';
import {
  DataTableActionDirective,
  DataTableCellDirective,
  DataTableColumn,
  DataTableComponent,
  DataTableRowState,
} from '../../shared/components/data-table/data-table.component';
import { DateStripComponent } from '../../shared/components/date-strip/date-strip.component';
import { GraphMetaComponent } from '../../shared/components/graph-meta/graph-meta.component';
import { PageContainerComponent } from '../../shared/components/page-container/page-container.component';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { SearchFieldComponent } from '../../shared/components/search-field/search-field.component';
import { type StateKind, stateKindOfError } from '../../shared/components/state-message/state-kind';
import { StateMessageComponent } from '../../shared/components/state-message/state-message.component';
import { SwipeRowComponent } from '../../shared/components/swipe-row/swipe-row.component';
import { TherapyTagComponent } from '../../shared/components/therapy-tag/therapy-tag.component';
import { PhIconComponent } from '../../shared/icons/ph-icon/ph-icon.component';
import { LaunchService } from '../../shared/launch/launch.service';
import { AiAssistantService } from '../../shared/services/ai-assistant.service';
import { ConnectivityService } from '../../shared/services/connectivity.service';
import { type ScreenAction, ScreenActionsService } from '../../shared/services/screen-actions.service';
import { PATIENTS_CONTEXT } from '../../shared/services/screen-contexts';
import { formatDayShortYear } from '../../shared/utils/br-date';
import { ClosurePatient, FollowUpClosureSheetComponent } from '../follow-up-closure/follow-up-closure-sheet.component';
import { HospitalContextService } from '../home/hospital-context.service';
import { ProfessionalProfileReader } from '../home/professional-profile';
import { UnreadNotificationsReader } from '../home/unread-notifications-reader';
import { ChangeLocationAction } from '../patient-hub/change-location/change-location.action';
import { MoveBedAction } from '../patient-hub/move-bed/move-bed.action';
import { PatientRegistrationAction } from '../patient-registration/patient-registration.action';
import { shiftFailureMessage, ShiftService } from '../shift/shift.service';
import {
  adequacyLabel,
  birthLabel,
  goalLabel,
  hasAdequacy,
  locationLabel,
  statusTags,
  therapyStartLabel,
} from './patient-card-labels';
import { PatientCard, TherapyType } from './patient-list.models';
import { PatientListAiCommandPort } from './patient-list-ai-command';
import { assemblePatientList } from './patient-list-assembly';
import { PatientListDay } from './patient-list-day';
import { PatientListSource } from './patient-list-source';

export interface PatientGroup {
  readonly key: string;
  readonly title: string;
  readonly patients: readonly PatientCard[];
}

function lowestGoal(adequacy: PatientCard['adequacy']): number {
  const values = [adequacy?.caloric ?? null, adequacy?.protein ?? null].filter((v): v is number => v !== null);

  return values.length === 0 ? Number.POSITIVE_INFINITY : Math.min(...values);
}

/** Fora da meta: ao menos uma adequação disponível abaixo de 50% (faixas alerta e crítico). */
function isOutOfTarget(adequacy: PatientCard['adequacy']): boolean {
  return lowestGoal(adequacy) < 50;
}

function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/gu, '')
    .toLowerCase()
    .trim();
}

function isSameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** Pacientes achados pela busca numa data diferente da escolhida. */
export interface DateHits {
  readonly day: Date;
  readonly label: string;
  readonly patients: readonly PatientCard[];
}

/** Quantos dias para trás a busca procura (a partir de hoje). */
export const SEARCH_WINDOW_DAYS = 30;

function matchesTerm(p: PatientCard, term: string): boolean {
  return normalize(`${p.name} ${p.ward} ${p.bed} leito ${p.ward} leito ${p.bed}`).includes(term);
}

const patientKey = (patient: PatientCard): string => patient.id;

/** Colunas da tabela do desktop (larguras padrão e mínimas em px); o usuário ajusta arrastando a divisória. */
const COLUMNS: readonly DataTableColumn[] = [
  { key: 'name', label: 'Paciente', minWidth: 180, sortable: true, width: 280 },
  { key: 'age', label: 'Idade / nascimento', minWidth: 110, sortable: true, width: 150 },
  { key: 'therapy', label: 'Terapia', minWidth: 130, sortable: true, width: 120 },
  { key: 'caloric', label: 'Meta calórica', minWidth: 130, sortable: true, width: 170 },
  { key: 'protein', label: 'Meta proteica', minWidth: 130, sortable: true, width: 170 },
  { key: 'location', label: 'Localização', minWidth: 130, sortable: true, width: 170 },
  { key: 'status', label: 'Status', minWidth: 200, sortable: true, width: 200 },
];

export type SortKey = 'name' | 'age' | 'therapy' | 'caloric' | 'protein' | 'location' | 'status' | 'priority';
export type SortDirection = 'asc' | 'desc';

/** Critérios pré-definidos dos chips do painel de Atalhos (FR-019). */
export type PresetSort = 'priority' | 'bed';

const SORT_OPTIONS = [
  { id: 'priority', label: 'Por prioridade' },
  { id: 'bed', label: 'Por leito' },
] as const;

const BED_COLLATOR = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' });

/** Voltar a ficar visível rebusca a lista; oculto não busca (FR-035). */
export function refreshesOnVisibility(state: DocumentVisibilityState): boolean {
  return state === 'visible';
}

export type PatientListStatus = 'loading' | 'ready' | 'error';

const PATIENT_LIST_ACTIONS: readonly ScreenAction[] = [{ id: 'end-follow-up', label: 'Encerrar acompanhamento' }];

const THERAPY_LABEL: Record<TherapyType, string> = { MISTA: 'VO · NE · NP', NE: 'NE', NP: 'NP', VO: 'VO' };

/** Terapia sem plano vigente: sem rótulo (a tag some), nunca um tipo inventado. */
function therapyLabelOf(therapy: TherapyType | null): string {
  return therapy === null ? '' : THERAPY_LABEL[therapy];
}

/** "74 anos · TN há 3 dias": só o que se sabe; sem nascimento nem terapia, a linha fica vazia. */
function metaLineOf(patient: PatientCard): string {
  return [
    patient.age === null ? '' : `${patient.age} anos`,
    patient.therapyDays === null ? '' : therapyStartLabel(patient.therapyDays),
  ]
    .filter(part => part !== '')
    .join(' · ');
}

/** Valor de ordenação de cada coluna; `null` = indisponível. */
const SORT_VALUE: Readonly<Record<SortKey, (p: PatientCard) => number | string | null>> = {
  age: p => p.age,
  caloric: p => p.adequacy?.caloric ?? null,
  location: p => `${p.ward} ${p.bed}`,
  name: p => p.name,
  priority: p => (Number.isFinite(lowestGoal(p.adequacy)) ? lowestGoal(p.adequacy) : null),
  protein: p => p.adequacy?.protein ?? null,
  // Sem tag de status (linha normal) fica sempre no fim, em qualquer direção.
  status: p => {
    const labels = statusTags({ ...p, launch: null }).map(t => t.label);

    return labels.length === 0 ? null : labels.join(' · ');
  },
  therapy: p => therapyLabelOf(p.therapy),
};

const SORT_LABEL: Readonly<Record<SortKey, string>> = {
  age: 'idade',
  caloric: 'meta calórica',
  location: 'leito',
  name: 'paciente',
  priority: 'prioridade',
  protein: 'meta proteica',
  status: 'status',
  therapy: 'terapia',
};

/**
 * Jornada Clínica — lista de pacientes da EMTN do hospital em contexto, na data de hoje
 * (US-004-1-01). Só exibe e navega: não produz dado clínico (FR-038).
 */
/** Arrasto mínimo (px) do puxar-para-atualizar. */
const PULL_THRESHOLD = 80;

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ButtonComponent,
    NgTemplateOutlet,
    DataTableActionDirective,
    DataTableCellDirective,
    DataTableComponent,
    DateStripComponent,
    FollowUpClosureSheetComponent,
    GraphMetaComponent,
    PageHeaderComponent,
    PageContainerComponent,
    PhIconComponent,
    SearchFieldComponent,
    StateMessageComponent,
    SwipeRowComponent,
    TherapyTagComponent,
  ],
  selector: 'app-patient-list',
  styleUrl: './patient-list.component.scss',
  templateUrl: './patient-list.component.html',
  host: {
    '(window:focus)': 'refresh()',
    '(document:visibilitychange)': 'onVisibility()',
  },
})
export class PatientListComponent implements OnInit {
  readonly selectedDate = signal(new Date());
  /**
   * Primeiro dia da faixa de datas: o início de terapia mais antigo da lista (a faixa cresce com o uso); sem dado, o dia
   * escolhido. `therapyDays` conta os dias desde o início até a data escolhida.
   */
  readonly firstDay = computed(() => {
    const chosen = this.selectedDate();
    const longest = Math.max(0, ...this.patients().map(p => p.therapyDays ?? 0));

    return new Date(chosen.getFullYear(), chosen.getMonth(), chosen.getDate() - longest);
  });
  /**
   * Modo somente leitura (FR-013/FR-014): qualquer data diferente de hoje (datas futuras seguem o mesmo
   * caminho, a confirmar no refinamento). Os swipes das US-004-1-08/09 devem consultar este sinal.
   */
  readonly readOnly = computed(() => !isSameDay(this.selectedDate(), this.today));
  /** Escolha dos pacientes do turno: pedida pela Home e com o turno do profissional já iniciado. */
  readonly turnMode = computed(() => this.turnRequested() && this.shift.mine() !== null && !this.readOnly());
  readonly status = signal<PatientListStatus>('loading');
  readonly patients = signal<readonly PatientCard[]>([]);
  readonly hospitalName = computed(() => this.context.selected()?.name ?? '');
  readonly unreadCount = signal(0);
  /** Aviso (texto, não só cor) quando o encerramento é tentado sem conexão (Offline da US-004-1-08). */
  readonly offlineNotice = signal('');
  /** Tipo do estado de erro de tela, decidido pelo status da falha (403 sem acesso; sem rede; erro). */
  readonly errorKind = signal<StateKind>('error');
  /** Paciente do modal de encerramento aberto pelo swipe (FT-004-9); `null` = fechado. */
  readonly closureTarget = signal<ClosurePatient | null>(null);
  readonly columns = COLUMNS;
  readonly rowKey = patientKey;
  /** Estado visual da linha na tabela: finalizado esmaece; escolhido (turno) pinta o fundo. */
  readonly rowState = computed(() => (patient: PatientCard): DataTableRowState | null => {
    if (patient.finished) {
      return 'finished';
    }

    return this.turnMode() && this.picked().has(patient.id) ? 'picked' : null;
  });
  /**
   * Ordenação pré-definida ativa (FR-019..022). `null` = nenhum chip acionado ainda: a lista segue a ordem
   * estável por leito (suposição da story, a confirmar com UX). Fica na tela enquanto ela estiver aberta,
   * independente da data selecionada.
   */
  // Padrão: prioridade (Fora/Dentro da meta), como no Figma "Ordenar: prioridade".
  readonly presetSort = signal<PresetSort | null>('priority');
  /** Texto da tag "Ordenar: …" (padrão: prioridade, ver `presetSort`). */
  readonly sortLabel = computed(() => SORT_LABEL[this.sortKey()]);
  readonly activeSort = computed<string | null>(() => this.presetSort());
  /** Prioridade: quem está fora da meta primeiro, do mais crítico ao menos. Leito: grupos por ala, leitos em ordem numérica. */
  readonly groups = computed<readonly PatientGroup[]>(() =>
    this.presetSort() === 'priority' ? this.priorityGroups() : this.bedGroups(),
  );
  /** Ordenação da tabela: uma coluna ordena todas as outras. Padrão: localização, crescente. */
  readonly sortKey = signal<SortKey>('priority');
  readonly sortDir = signal<SortDirection>('asc');
  /** Texto da busca (Figma 4690:24100): paciente, leito ou ala. */
  readonly query = signal('');
  /** Pacientes que passam na busca (o título continua contando todos). */
  /** Meus · Todos (jornada clínica): "Meus" mostra só os pacientes do médico logado. */
  readonly scope = signal<'all' | 'mine'>('all');
  /** Id do usuário logado; sem ele (dev sem sessão) o filtro "Meus" fica oculto. */
  readonly myUserId = inject(ProfessionalProfileReader, { optional: true })?.read().id ?? null;
  /** Divisão do dia por médico: "Michelle 8 · Bruna 7 · sem médico 2"; some quando ninguém tem médico definido. */
  readonly division = computed(() => {
    const counts = new Map<string, number>();
    let without = 0;

    for (const p of this.patients()) {
      const name = p.responsibleName?.trim() ?? '';

      if (name === '') {
        without++;
      } else {
        const first = name.split(' ').find(part => !['Dr.', 'Dra.'].includes(part)) ?? name;

        counts.set(first, (counts.get(first) ?? 0) + 1);
      }
    }
    if (counts.size === 0) {
      return '';
    }

    return [
      ...[...counts].map(([name, total]) => `${name} ${total}`),
      ...(without > 0 ? [`sem médico ${without}`] : []),
    ].join(' · ');
  });
  readonly filtered = computed(() => {
    const term = normalize(this.query());
    const base =
      this.scope() === 'mine' && this.myUserId !== null
        ? this.patients().filter(
            p => p.responsibleUserId === this.myUserId || this.shift.mine()?.patientIds.includes(p.id),
          )
        : this.patients();

    const launching = this.onlyToLaunch() ? base.filter(p => this.launch.statusOf(p.id) === 'to-launch') : base;

    return term === '' ? launching : launching.filter(p => matchesTerm(p, term));
  });
  /** Resultados da busca em outras datas, agrupados por data (mais recente primeiro); vazio sem busca. */
  readonly otherDates = signal<readonly DateHits[]>([]);
  readonly sorted = computed(() => {
    const value = SORT_VALUE[this.sortKey()];
    const sign = this.sortDir() === 'asc' ? 1 : -1;
    const collator = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' });
    const present = this.filtered().filter(p => value(p) !== null);
    // Sem dado (indisponível) fica sempre no fim, em qualquer direção.
    const missing = this.filtered().filter(p => value(p) === null);

    present.sort((a, b) => {
      const x = value(a) as number | string;
      const y = value(b) as number | string;

      return (typeof x === 'number' && typeof y === 'number' ? x - y : collator.compare(String(x), String(y))) * sign;
    });

    return [...present, ...missing];
  });
  /** Título do cabeçalho: contagem quando carregou, senão o nome da área. */
  readonly title = computed(() => (this.status() === 'ready' ? this.countLabel() : 'Pacientes'));
  /** Contexto abaixo do título: hospital, modo somente leitura e quantos estão fora da meta (só quando há algum). */
  readonly subtitle = computed(() => {
    const parts = [this.hospitalName()];

    if (this.readOnly()) {
      parts.push('Somente leitura');
    }
    if (this.status() === 'ready' && this.outOfTargetCount() > 0) {
      parts.push(this.outOfTargetCount() + ' fora da meta');
    }

    return parts.join(' · ');
  });
  readonly outOfTargetCount = computed(() => this.patients().filter(p => isOutOfTarget(p.adequacy)).length);
  readonly countLabel = computed(() => {
    const n = this.patients().length;

    return `${n} ${n === 1 ? 'paciente' : 'pacientes'}`;
  });

  protected readonly therapyStartLabel = therapyStartLabel;
  protected readonly birthLabel = birthLabel;
  protected readonly metaLine = metaLineOf;
  protected readonly statusTags = statusTags;
  protected readonly adequacyLabel = adequacyLabel;
  protected readonly hasAdequacy = hasAdequacy;
  protected readonly goalLabel = goalLabel;
  protected readonly locationLabel = locationLabel;
  protected readonly aiAssistant = inject(AiAssistantService);

  protected readonly skeletonRows = [1, 2, 3, 4, 5];
  /** Turno de trabalho: o profissional já iniciou o turno e vai escolher os pacientes que visitará (`?turno=1`). */
  protected readonly shift = inject(ShiftService);
  protected readonly launch = inject(LaunchService);
  /** Filtro "A lançar": só pacientes com algo novo para copiar para o sistema do hospital. */
  protected readonly onlyToLaunch = signal(false);
  /** Pacientes marcados na escolha do turno (começa com os já gravados no turno). */
  protected readonly picked = signal<ReadonlySet<string>>(new Set());
  protected readonly turnSaving = signal(false);
  protected readonly turnError = signal<string | null>(null);

  private readonly context = inject(HospitalContextService);
  private readonly source = inject(PatientListSource);
  private readonly clinicalParams = inject(ClinicalParamsService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute, { optional: true });
  private readonly launchRequested = toSignal(
    (this.route?.queryParamMap ?? of<ParamMap | null>(null)).pipe(
      map((p: ParamMap | null) => p?.get('lancar') === '1'),
    ),
    { initialValue: false },
  );
  private readonly turnRequested = toSignal(
    (this.route?.queryParamMap ?? of<ParamMap | null>(null)).pipe(map((p: ParamMap | null) => p?.get('turno') === '1')),
    { initialValue: false },
  );
  private readonly connectivity = inject(ConnectivityService);
  private readonly unread = inject(UnreadNotificationsReader);
  private readonly screenActions = inject(ScreenActionsService);
  private readonly patientRegistration = inject(PatientRegistrationAction);
  private readonly moveBed = inject(MoveBedAction);
  private readonly changeLocation = inject(ChangeLocationAction);
  private readonly aiCommand = inject(PatientListAiCommandPort);
  private readonly priorityGroups = computed<readonly PatientGroup[]>(() => {
    const out = this.filtered()
      .filter(p => isOutOfTarget(p.adequacy))
      .sort((a, b) => lowestGoal(a.adequacy) - lowestGoal(b.adequacy));
    // Sem nenhum valor de adequação não se sabe se está na meta: não entra em "Dentro da meta".
    const within = this.filtered().filter(p => hasAdequacy(p.adequacy) && !isOutOfTarget(p.adequacy));
    const unknown = this.filtered().filter(p => !hasAdequacy(p.adequacy));

    return [
      { key: 'out', patients: out, title: 'Fora da meta' },
      { key: 'in', patients: within, title: 'Dentro da meta' },
      { key: 'unknown', patients: unknown, title: 'Sem adequação' },
    ].filter(g => g.patients.length > 0);
  });
  private readonly bedGroups = computed<readonly PatientGroup[]>(() => {
    const byWard = new Map<string, PatientCard[]>();

    for (const patient of this.filtered()) {
      byWard.set(patient.ward, [...(byWard.get(patient.ward) ?? []), patient]);
    }

    return [...byWard.entries()]
      .sort(([a], [b]) => BED_COLLATOR.compare(a, b))
      .map(([ward, patients]) => ({
        key: `ward:${ward}`,
        patients: [...patients].sort((a, b) => BED_COLLATOR.compare(a.bed, b.bed)),
        title: ward,
      }));
  });
  private generation = 0;
  private searchGeneration = 0;
  private pullFrom: number | null = null;
  private readonly today = new Date();
  private readonly lastDay = inject(PatientListDay);

  constructor() {
    this.selectedDate.set(this.lastDay.day() ?? this.today);
    effect(onCleanup => {
      onCleanup(this.screenActions.registerContext(PATIENTS_CONTEXT));
    });

    // Atalhos da tela (padrão de cadastro): ações principais; os cadastro e edição navegam à FT-002-1 (US-004-1-07).
    // Em modo somente leitura (FR-014) todas levam a fluxos de escrita e saem dos atalhos.
    effect(onCleanup => {
      const hospitalId = (): number | undefined => this.context.selected()?.id;
      const actions: readonly ScreenAction[] = this.readOnly()
        ? []
        : [
            this.patientRegistration.build(),
            // US-002-2-02: fora da tela do paciente, o leito é movido citando o nome (hospital ativo).
            this.moveBed.buildByName(hospitalId),
            this.changeLocation.buildByName(hospitalId),
            { id: 'edit-patient', label: 'Alterar dados de paciente', navigate: (): void => this.editPatient() },
            ...PATIENT_LIST_ACTIONS,
          ];

      onCleanup(this.screenActions.register(actions));
    });
    // Chips de ordenação no painel de Atalhos: ordenar não altera dado do paciente, vale também em modo leitura.
    effect(onCleanup => {
      onCleanup(
        this.screenActions.registerSort({
          active: this.activeSort,
          options: SORT_OPTIONS,
          select: id => this.selectSort(id as PresetSort),
        }),
      );
    });
    // Comando de IA (texto/áudio) do painel de Atalhos: só encaminhado à FT-003-4, nunca interpretado aqui.
    // Não altera dado do paciente, então vale também em modo somente leitura.
    effect(onCleanup => {
      onCleanup(this.screenActions.registerCommandHandler(command => this.aiCommand.send(command)));
    });
    effect(() => {
      const hospitalId = this.context.selected()?.id;

      if (hospitalId !== undefined) {
        void this.shift.refresh(hospitalId);
        void this.launch.refresh(hospitalId, this.selectedDate());
      }
    });
    // Vindo do contador "a lançar" da Home (`?lancar=1`), a lista já abre filtrada.
    effect(() => {
      if (this.launchRequested()) {
        untracked(() => this.onlyToLaunch.set(true));
      }
    });
    // Ao entrar na escolha do turno, parte dos pacientes já gravados no turno.
    effect(() => {
      if (this.turnMode()) {
        this.picked.set(new Set(this.shift.mine()?.patientIds ?? []));
      }
    });

    effect(() => {
      const hospitalId = this.context.selected()?.id;
      const day = this.selectedDate();

      if (hospitalId !== undefined) {
        void this.load(hospitalId, day);
      }
    });

    // A busca procura em toda a listagem: o que existir em datas anteriores aparece em tabelas por data.
    effect(() => {
      const term = normalize(this.query());
      const hospitalId = this.context.selected()?.id;
      const day = this.selectedDate();

      if (term === '' || hospitalId === undefined) {
        // Descarta também a busca em andamento: o resultado dela não pode reaparecer depois de limpar o campo.
        this.searchGeneration++;
        untracked(() => this.otherDates.set([]));

        return;
      }
      untracked(() => void this.searchOtherDates(hospitalId, day, term));
    });
  }

  async ngOnInit(): Promise<void> {
    this.unreadCount.set(await this.unread.countUnread());
  }

  async load(hospitalId: number, day: Date = this.selectedDate()): Promise<void> {
    const generation = ++this.generation;

    this.status.set('loading');
    try {
      const [census, params] = await Promise.all([
        this.source.loadCensus(hospitalId, day),
        this.clinicalParams.forHospital(hospitalId),
      ]);

      if (generation === this.generation) {
        this.patients.set(assemblePatientList(census, hospitalId, day, params));
        this.errorKind.set('error');
        this.status.set('ready');
      }
    } catch (failure) {
      if (generation === this.generation) {
        this.errorKind.set(stateKindOfError(failure));
        this.status.set('error');
      }
    }
  }

  /**
   * Nova busca silenciosa (FR-035/FR-036/FR-039): ao receber foco ou puxar-para-atualizar. Mantém a lista
   * atual (sem piscar), a ordenação e a data; sem conexão ou com erro, segue o último cache local.
   */
  async refresh(): Promise<void> {
    const id = this.context.selected()?.id;

    if (id === undefined || !this.connectivity.online() || this.status() === 'loading') {
      return;
    }
    const generation = ++this.generation;
    const day = this.selectedDate();

    try {
      const [census, params] = await Promise.all([
        this.source.loadCensus(id, day),
        this.clinicalParams.forHospital(id),
      ]);

      if (generation === this.generation) {
        this.patients.set(assemblePatientList(census, id, day, params));
        this.status.set('ready');
      }
    } catch {
      // Mantém o último cache exibido.
    }
  }

  /** Procura o termo nos últimos dias; um paciente aparece só na data mais recente em que foi achado. */
  async searchOtherDates(hospitalId: number, selected: Date, term: string): Promise<void> {
    const generation = ++this.searchGeneration;
    const days = Array.from({ length: SEARCH_WINDOW_DAYS + 1 }, (_, i) => {
      const d = new Date(this.today);

      d.setDate(d.getDate() - i);

      return d;
    }).filter(d => !isSameDay(d, selected));
    const seen = new Set(this.filtered().map(p => p.id));
    const hits: DateHits[] = [];

    try {
      const params = await this.clinicalParams.forHospital(hospitalId);
      const lists = await Promise.all(
        days.map(async d => assemblePatientList(await this.source.loadCensus(hospitalId, d), hospitalId, d, params)),
      );

      days.forEach((day, i) => {
        const found = lists[i].filter(p => matchesTerm(p, term) && !seen.has(p.id));

        for (const p of found) {
          seen.add(p.id);
        }
        if (found.length > 0) {
          hits.push({
            day,
            label: isSameDay(day, this.today) ? 'Hoje' : `Data ${formatDayShortYear(day)}`,
            patients: found,
          });
        }
      });
    } catch {
      return;
    }
    if (generation === this.searchGeneration) {
      this.otherDates.set(hits);
    }
  }

  /** Chip acionado: o novo critério substitui o anterior; acionar o ativo o mantém (FR-021). */
  selectSort(sort: PresetSort): void {
    this.presetSort.set(sort);
    // A tabela do desktop acompanha o critério pré-definido (prioridade ou leito).
    this.sortKey.set(sort === 'priority' ? 'priority' : 'location');
    this.sortDir.set('asc');
  }

  /** Digitação na busca. */
  /** Escolha no seletor "Ordenar". */
  onSortSelect(event: Event): void {
    this.selectSort((event.target as HTMLSelectElement).value as PresetSort);
  }

  retry(): void {
    const id = this.context.selected()?.id;

    if (id !== undefined) {
      void this.load(id);
    }
  }

  openNotifications(): void {
    void this.router.navigate(['/notifications']);
  }

  /** Clique no título: nova coluna ordena crescente; a mesma coluna alterna crescente e decrescente. */
  sortBy(key: SortKey): void {
    if (this.sortKey() === key) {
      this.sortDir.update(d => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      this.sortKey.set(key);
      this.sortDir.set('asc');
    }
  }

  /** Linha da tabela clicada: abre o paciente (com o dia da tabela, em somente leitura nas datas anteriores). */
  openRow(row: unknown, day: Date | null): void {
    this.openPatient((row as PatientCard).id, day);
  }

  /** Cadastro pertence à FT-002-1: abre no painel a mesma conversa do atalho "Cadastrar paciente" (FR-027). */
  registerPatient(): void {
    this.aiAssistant.openAction(this.patientRegistration.build());
  }

  /** Alteração de dados pertence à FT-002-1: entrada do fluxo de edição, onde o paciente é escolhido (FR-027). */
  editPatient(): void {
    void this.router.navigate(['/patients', 'edit']);
  }

  /**
   * Troca a data do carrossel; a lista recarrega via effect. Navega direto, sem confirmação (Thiago, 2026-11-24:
   * muda o FR-012); voltar a hoje restaura o modo normal (FR-015) e datas anteriores abrem em somente leitura.
   */
  selectDate(day: Date): void {
    this.selectedDate.set(day);
    this.lastDay.day.set(day);
  }

  /**
   * Swipe à esquerda (FR-029): abre o modal de encerramento da FT-004-9 (o mesmo do Hub) com o paciente em
   * contexto. Só lê: a gravação e a exigência de conexão ficam no modal (FR-001a).
   */
  endFollowUp(id: string): void {
    const patient = this.patients().find(p => p.id === id);

    if (this.readOnly() || patient === undefined) {
      return;
    }
    this.offlineNotice.set('');
    this.closureTarget.set({ bed: patient.bed, id: patient.id, name: patient.name, ward: patient.ward });
  }

  /** Encerramento gravado: o paciente sai da lista a partir da data de efeito (FR-005). */
  closureSaved(): void {
    this.retry();
  }

  closeClosure(): void {
    this.closureTarget.set(null);
  }

  /**
   * Swipe à direita (FR-033): só navega ao fluxo de alteração de leito da FT-002-2 (rota provisória),
   * com o paciente em contexto. Sem modal, validação ou registro aqui (FR-034/FR-037). Offline, não navega.
   */
  changeBed(id: string): void {
    if (this.readOnly()) {
      return;
    }
    if (!this.connectivity.online()) {
      this.offlineNotice.set('Conexão necessária para alterar o leito.');

      return;
    }
    this.offlineNotice.set('');
    void this.router.navigate(['/patients', id, 'change-bed']);
  }

  /**
   * Abre o paciente. Numa data anterior à de hoje, leva a data filtrada junto (`?data=aaaa-mm-dd`): o paciente abre
   * naquele dia, em somente leitura (Thiago, 2026-11-25).
   */
  openPatient(id: string, day: Date | null = null): void {
    if (this.turnMode()) {
      this.togglePicked(id);

      return;
    }
    const target = day ?? (this.readOnly() ? this.selectedDate() : null);

    if (target !== null && !isSameDay(target, this.today)) {
      const month = String(target.getMonth() + 1).padStart(2, '0');
      const dd = String(target.getDate()).padStart(2, '0');

      void this.router.navigate(['/patients', id], {
        queryParams: { data: `${target.getFullYear()}-${month}-${dd}` },
      });

      return;
    }
    void this.router.navigate(['/patients', id]);
  }

  /** Marca ou desmarca um paciente na escolha do turno. */
  togglePicked(id: string): void {
    if (this.shift.takenBy().has(id)) {
      return;
    }
    this.picked.update(current => {
      const next = new Set(current);

      if (!next.delete(id)) {
        next.add(id);
      }

      return next;
    });
  }

  /** Grava os pacientes escolhidos no turno e volta à lista normal. */
  async confirmTurn(): Promise<void> {
    if (this.turnSaving()) {
      return;
    }
    this.turnSaving.set(true);
    this.turnError.set(null);
    try {
      await this.shift.savePatients([...this.picked()]);
      await this.startReview();
    } catch {
      this.turnError.set(
        'Algum paciente já está em atendimento por outro profissional do seu perfil. Atualize e escolha de novo.',
      );
      await this.shift.refresh(this.context.selected()?.id ?? 0);
    } finally {
      this.turnSaving.set(false);
    }
  }

  /** Inicia o turno (sem geolocalização por ora) e abre a escolha dos pacientes. */
  async startTurn(): Promise<void> {
    const hospitalId = this.context.selected()?.id;

    if (hospitalId === undefined) {
      return;
    }
    this.turnError.set(null);
    const result = await this.shift.start(hospitalId);

    if (!result.ok) {
      this.turnError.set(shiftFailureMessage(result));

      return;
    }
    await this.router.navigate(['/patients'], { queryParams: { turno: '1' } });
  }

  /** Encerra o turno do profissional e libera os pacientes dele. */
  async endTurn(): Promise<void> {
    await this.shift.end();
  }

  /** Sai da escolha do turno sem gravar. */
  async leaveTurn(): Promise<void> {
    await this.router.navigate(['/patients'], { replaceUrl: true });
  }

  protected bellLabel(): string {
    const count = this.unreadCount();

    return count > 0 ? `Notificações, ${count} não lidas` : 'Notificações';
  }

  /** Tom da barra de meta: crítico <20, alerta <50, na meta; sem dado não há barra. */
  protected goalTone(value: number | null): 'alert' | 'warning' | 'success' | 'none' {
    if (value === null) {
      return 'none';
    }

    if (value < 20) {
      return 'alert';
    }

    return value < 50 ? 'warning' : 'success';
  }

  protected therapyLabel(therapy: TherapyType | null): string {
    return therapyLabelOf(therapy);
  }

  protected onVisibility(): void {
    if (refreshesOnVisibility(document.visibilityState)) {
      void this.refresh();
    }
  }

  /** Puxar-para-atualizar: arrasto vertical de mais de 80px a partir do topo da página. */
  protected pullStart(event: TouchEvent): void {
    this.pullFrom = window.scrollY <= 0 ? event.touches[0].clientY : null;
  }

  protected pullEnd(event: TouchEvent): void {
    const from = this.pullFrom;

    this.pullFrom = null;
    if (from !== null && event.changedTouches[0].clientY - from > PULL_THRESHOLD) {
      void this.refresh();
    }
  }

  /** Atendimento paciente por paciente: abre o primeiro da fila (na ordem da tela); sem escolhidos, volta à lista. */
  private async startReview(): Promise<void> {
    const ids = this.sorted()
      .map(p => p.id)
      .filter(id => this.picked().has(id));

    if (ids.length === 0) {
      await this.leaveTurn();

      return;
    }
    await this.router.navigate(['/patients', ids[0]], { queryParams: { fila: ids.join(',') } });
  }
}
