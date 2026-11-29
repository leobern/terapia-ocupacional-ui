import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';

import { PhIconComponent } from '../../icons/ph-icon/ph-icon.component';
import { CalendarPopoverComponent } from '../calendar-popover/calendar-popover.component';

export interface DateStripDay {
  readonly date: Date;
  readonly weekday: string;
  readonly dayOfMonth: number;
  readonly selected: boolean;
  readonly label: string;
  /** `today`: a última casa, quando o selecionado é uma data anterior — "Hoje" com a seta que volta a hoje. */
  readonly kind: 'day' | 'today';
}

const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const WEEKDAYS_LONG = [
  'domingo',
  'segunda-feira',
  'terça-feira',
  'quarta-feira',
  'quinta-feira',
  'sexta-feira',
  'sábado',
];
/** Máximo de dias visíveis; a faixa mostra menos quando a coluna é estreita. */
const MAX_VISIBLE_DAYS = 5;
/** O calendário só aparece quando há mais de 3 dias de dados. */
const MIN_DAYS_FOR_CALENDAR = 3;
/** Medidas do Figma v2/DateStrip (4598:1613): dia 48px, seta 40px, gap 4, sem padding e borda 1. */
const DAY_WIDTH = 48;
const ARROW_WIDTH = 40;
const GAP = 4;
const CHROME_WIDTH = 2 * ARROW_WIDTH + 2 + GAP;
/** Botão de calendário (48px) e o espaço de 8px até a faixa (Figma 4870:19576). */
const CALENDAR_BUTTON_WIDTH = 56;

/** Quantos dias cabem na largura: de 1 a 5. */
export function visibleDaysFor(width: number): number {
  return Math.max(1, Math.min(MAX_VISIBLE_DAYS, Math.floor((width - CHROME_WIDTH) / (DAY_WIDTH + GAP))));
}
const MS_DAY = 86_400_000;

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function addDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

function diffDays(a: Date, b: Date): number {
  return Math.round((startOfDay(a).getTime() - startOfDay(b).getTime()) / MS_DAY);
}

/**
 * Carrossel de datas (Figma v2/DateStrip, estados "hoje" e "outras"). Ocupa 100% da coluna e mostra de 5 até 1 dia,
 * conforme a largura, com o espaço entre eles distribuído automaticamente.
 *
 * - **Hoje:** o dia de hoje fica selecionado (azul) no ÚLTIMO item à direita; não há datas futuras (`maxDate`) e a
 *   seta da direita some.
 * - **Outras:** ao voltar no tempo, o destaque anda para trás e fica **cinza**; a última casa vira "Hoje →" (azul) e
 *   leva direto a hoje. A janela só rola quando o destaque chega a uma extremidade.
 *
 * O botão de calendário à direita (Figma 4915:22340) abre o `app-calendar-popover` sob a faixa; escolher um dia fecha o
 * calendário e emite a data, como os dias da faixa. O componente apenas emite a escolha; a regra de data retroativa é
 * do consumidor.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:click)': 'onDocumentClick($event)',
    '(document:keydown.escape)': 'closeCalendar()',
    '[class.date-strip--header]': "variant() === 'header'",
  },
  imports: [CalendarPopoverComponent, PhIconComponent],
  selector: 'app-date-strip',
  styleUrl: './date-strip.component.scss',
  templateUrl: './date-strip.component.html',
})
export class DateStripComponent {
  /** `header`: 250px de largura (3 dias), dentro do cabeçalho (Figma 4772:25062); `default`: a largura da coluna. */
  readonly variant = input<'default' | 'header'>('default');
  readonly selected = input.required<Date>();
  /** Última data selecionável (hoje, por padrão): o carrossel nunca avança além dela. */
  readonly maxDate = input<Date>(new Date());
  /**
   * Primeiro dia com dados (ex.: o primeiro dia de terapia do paciente): a faixa cresce com o uso, mostrando só os dias
   * que existem. Sem ele (`null`) não há limite. Com até 3 dias o calendário nem aparece (Thiago, 2026-11-29).
   */
  readonly minDate = input<Date | null>(null);

  /** Dias com pendências (`aaaa-mm-dd`) para o ponto vermelho e a legenda do calendário; sem isso, o calendário não tem legenda. */
  readonly pendingDates = input<readonly string[] | null>(null);

  readonly dateChange = output<Date>();

  protected readonly calendarOpen = signal(false);

  /** Dias visíveis agora, conforme a largura da coluna. */
  protected readonly visible = signal(MAX_VISIBLE_DAYS);

  /** O selecionado é hoje (estado "hoje"); senão, estado "outras". */
  protected readonly isToday = computed(() => diffDays(this.selected(), this.maxDate()) >= 0);

  /** Com datas anteriores e espaço para 2 ou mais casas, a última é o atalho "Hoje". */
  protected readonly showTodayTile = computed(() => !this.isToday() && this.visible() >= 2);

  protected readonly days = computed<readonly DateStripDay[]>(() => {
    const start = this.windowStart();
    const selected = startOfDay(this.selected());
    const common = Array.from({ length: this.slots() }, (_, i): DateStripDay => {
      const date = addDays(start, i);

      return {
        date,
        dayOfMonth: date.getDate(),
        kind: 'day',
        label: `${WEEKDAYS_LONG[date.getDay()]}, ${date.getDate()}`,
        selected: diffDays(date, selected) === 0,
        weekday: WEEKDAYS[date.getDay()],
      };
    });

    if (!this.showTodayTile()) {
      return common;
    }
    const today = startOfDay(this.maxDate());

    return [
      ...common,
      {
        date: today,
        dayOfMonth: today.getDate(),
        kind: 'today',
        label: 'Ir para hoje',
        selected: false,
        weekday: 'hoje',
      },
    ];
  });

  protected readonly canGoForward = computed(() => diffDays(this.selected(), this.maxDate()) < 0);

  /** Quantos dias existem de `minDate` até `maxDate` (sem limite = infinito). */
  protected readonly spanDays = computed(() => {
    const min = this.minDate();

    return min === null ? Number.POSITIVE_INFINITY : Math.max(1, diffDays(this.maxDate(), min) + 1);
  });

  /**
   * Faixa ainda curta (menos dias do que cabem): fica pequena, alinhada à esquerda, e vai crescendo a cada dia novo
   * (Thiago, 2026-11-29). Cheia, ocupa a largura da coluna como antes.
   */
  protected readonly growing = computed(() => this.minDate() !== null && this.spanDays() < this.visible());

  /** O botão de calendário só aparece com mais de 3 dias de dados. */
  protected readonly calendarVisible = computed(() => this.spanDays() > MIN_DAYS_FOR_CALENDAR);

  protected readonly canGoBack = computed(() => {
    const min = this.minDate();

    return min === null || diffDays(this.selected(), min) > 0;
  });

  /** Quantas casas de dias comuns (o atalho "Hoje" ocupa a última, quando existe). */
  private readonly slots = computed(() => Math.min(this.visible(), this.spanDays()) - (this.showTodayTile() ? 1 : 0));

  /** Primeiro dia da janela. Recalculado só quando o selecionado sai dela. */
  private readonly windowStart = linkedSignal<{ selected: Date; max: Date; min: Date | null; size: number }, Date>({
    source: () => ({
      max: this.maxDate(),
      min: this.minDate(),
      selected: this.selected(),
      size: Math.max(1, this.slots()),
    }),
    computation: (source, previous) => {
      const selected = startOfDay(source.selected);
      const max = startOfDay(source.max);
      // A janela nunca começa antes do primeiro dia com dados.
      const floor = (date: Date): Date =>
        source.min !== null && diffDays(date, source.min) < 0 ? startOfDay(source.min) : date;

      // Estado inicial; ou a faixa cresceu (dia novo ou paciente mais antigo) estando em "hoje": a janela volta a terminar nele.
      const grew = previous !== undefined && source.size > previous.source.size && diffDays(selected, max) === 0;

      if (previous === undefined || grew) {
        // Estado inicial: a janela termina em maxDate; se o selecionado for mais antigo, ele vira o primeiro item.
        const start = floor(addDays(max, -(source.size - 1)));

        return diffDays(selected, start) < 0 ? selected : start;
      }

      const index = diffDays(selected, previous.value);

      if (index < 0) {
        return selected;
      }

      if (index >= source.size) {
        return floor(addDays(selected, -(source.size - 1)));
      }

      // Com a faixa crescendo (um dia novo por dia) o início antigo pode ficar para trás do tamanho da janela.
      return floor(previous.value);
    },
  });

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    const host = this.host;
    const observer = new ResizeObserver(() => {
      // Elemento escondido (largura 0): mantém o que já mostra, em vez de cair para 1 dia.
      if (host.clientWidth > 0) {
        this.visible.set(visibleDaysFor(host.clientWidth - CALENDAR_BUTTON_WIDTH));
      }
    });

    observer.observe(host);
    inject(DestroyRef).onDestroy(() => observer.disconnect());
  }

  protected toggleCalendar(): void {
    this.calendarOpen.update(open => !open);
  }

  protected closeCalendar(): void {
    this.calendarOpen.set(false);
  }

  /** Clique fora da faixa e do calendário fecha o calendário. */
  protected onDocumentClick(event: Event): void {
    if (this.calendarOpen() && !this.host.contains(event.target as Node)) {
      this.calendarOpen.set(false);
    }
  }

  /** Dia escolhido no calendário: fecha e emite (sem confirmação); dias futuros nem chegam aqui. */
  protected pickFromCalendar(date: Date): void {
    this.calendarOpen.set(false);
    this.dateChange.emit(startOfDay(date));
  }

  protected shift(offset: number): void {
    if ((offset > 0 && !this.canGoForward()) || (offset < 0 && !this.canGoBack())) {
      return;
    }

    this.dateChange.emit(addDays(startOfDay(this.selected()), offset));
  }

  protected pick(day: DateStripDay): void {
    if (day.kind === 'today') {
      this.dateChange.emit(startOfDay(this.maxDate()));

      return;
    }
    const min = this.minDate();

    if (!day.selected && diffDays(day.date, this.maxDate()) <= 0 && (min === null || diffDays(day.date, min) >= 0)) {
      this.dateChange.emit(day.date);
    }
  }
}
