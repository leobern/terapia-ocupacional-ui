import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, output, signal } from '@angular/core';

import { PhIconComponent } from '../../icons/ph-icon/ph-icon.component';
import { ButtonComponent } from '../button/button.component';

const MONTHS = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];
const MONTHS_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const WEEKDAYS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];

export type CalendarView = 'days' | 'months';

export interface CalendarCell {
  readonly date: Date;
  readonly day: number;
  readonly key: string;
  readonly selected: boolean;
  readonly today: boolean;
  readonly disabled: boolean;
  readonly pending: boolean;
  readonly label: string;
}

export interface CalendarMonth {
  readonly index: number;
  readonly name: string;
  readonly selected: boolean;
  readonly disabled: boolean;
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

/** `aaaa-mm-dd` no fuso local (a mesma chave que as telas usam para os dias com pendências). */
export function calendarDayKey(date: Date): string {
  const pad = (value: number): string => String(value).padStart(2, '0');

  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * Calendário em popover (Figma `v2/CalendarPopover`, views dias e meses): setas de mês, seletores de mês e ano, grade do
 * mês com o dia escolhido em azul, hoje com contorno, dias futuros desabilitados, ponto vermelho nos dias com pendências
 * (e a legenda, só quando a tela informa `pendingDates`) e o atalho "Ir para hoje". Escolher um dia emite `dateChange`
 * (quem abre fecha o popover, sem confirmação); tocar no mês ou no ano abre a view de meses.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ButtonComponent, PhIconComponent],
  selector: 'app-calendar-popover',
  styleUrl: './calendar-popover.component.scss',
  templateUrl: './calendar-popover.component.html',
})
export class CalendarPopoverComponent {
  readonly selected = input.required<Date>();
  /** Última data selecionável (hoje, por padrão). */
  readonly maxDate = input<Date>(new Date());
  /** Primeiro dia com dados: dias antes dele ficam desabilitados e o mês/ano só viram seleção quando há mais de um. */
  readonly minDate = input<Date | null>(null);
  /** Dias com pendências (`aaaa-mm-dd`); só quando informado aparece o ponto vermelho e a legenda. */
  readonly pendingDates = input<readonly string[] | null>(null);

  readonly dateChange = output<Date>();

  protected readonly weekdays = WEEKDAYS;
  protected readonly view = signal<CalendarView>('days');
  /** Mês exibido: começa no do selecionado e acompanha as setas. */
  protected readonly shown = linkedSignal(() => new Date(this.selected().getFullYear(), this.selected().getMonth(), 1));

  protected readonly monthName = computed(() => MONTHS[this.shown().getMonth()]);
  protected readonly year = computed(() => this.shown().getFullYear());
  protected readonly showLegend = computed(() => this.pendingDates() !== null);

  /** Mais de um mês de dados: só então o mês vira seleção (senão é só o nome). */
  protected readonly multiMonth = computed(() => {
    const min = this.minDate();
    const max = startOfDay(this.maxDate());

    return min === null || min.getFullYear() !== max.getFullYear() || min.getMonth() !== max.getMonth();
  });

  /** Mais de um ano de dados: só então o ano aparece (e vira seleção). */
  protected readonly multiYear = computed(() => {
    const min = this.minDate();

    return min === null || min.getFullYear() !== startOfDay(this.maxDate()).getFullYear();
  });

  protected readonly canPrevMonth = computed(() => {
    const min = this.minDate();
    const shown = this.shown();

    return (
      min === null ||
      shown.getFullYear() > min.getFullYear() ||
      (shown.getFullYear() === min.getFullYear() && shown.getMonth() > min.getMonth())
    );
  });

  protected readonly canPrevYear = computed(() => {
    const min = this.minDate();

    return min === null || this.year() > min.getFullYear();
  });

  protected readonly cells = computed<readonly (CalendarCell | null)[]>(() => {
    const shown = this.shown();
    const first = shown.getDay();
    const total = new Date(shown.getFullYear(), shown.getMonth() + 1, 0).getDate();
    const selected = calendarDayKey(this.selected());
    const max = startOfDay(this.maxDate());
    const min = this.minDate() === null ? null : startOfDay(this.minDate() as Date);
    const pending = new Set(this.pendingDates() ?? []);
    const cells: (CalendarCell | null)[] = Array.from({ length: first }, () => null);

    for (let day = 1; day <= total; day++) {
      const date = new Date(shown.getFullYear(), shown.getMonth(), day);
      const key = calendarDayKey(date);

      cells.push({
        date,
        day,
        disabled: date.getTime() > max.getTime() || (min !== null && date.getTime() < min.getTime()),
        key,
        label: `${day} de ${MONTHS[shown.getMonth()]} de ${shown.getFullYear()}`,
        pending: pending.has(key),
        selected: key === selected,
        today: key === calendarDayKey(max),
      });
    }
    while (cells.length % 7 !== 0) {
      cells.push(null);
    }

    return cells;
  });

  protected readonly months = computed<readonly CalendarMonth[]>(() => {
    const max = startOfDay(this.maxDate());
    const year = this.year();

    const min = this.minDate();

    return MONTHS_SHORT.map((name, index) => ({
      disabled:
        year > max.getFullYear() ||
        (year === max.getFullYear() && index > max.getMonth()) ||
        (min !== null && (year < min.getFullYear() || (year === min.getFullYear() && index < min.getMonth()))),
      index,
      name,
      selected: year === this.selected().getFullYear() && index === this.selected().getMonth(),
    }));
  });

  protected readonly canNextMonth = computed(() => {
    const max = startOfDay(this.maxDate());
    const shown = this.shown();

    return (
      shown.getFullYear() < max.getFullYear() ||
      (shown.getFullYear() === max.getFullYear() && shown.getMonth() < max.getMonth())
    );
  });

  protected readonly canNextYear = computed(() => this.year() < startOfDay(this.maxDate()).getFullYear());

  protected shiftMonth(offset: number): void {
    if ((offset > 0 && !this.canNextMonth()) || (offset < 0 && !this.canPrevMonth())) {
      return;
    }
    this.shown.update(current => new Date(current.getFullYear(), current.getMonth() + offset, 1));
  }

  protected shiftYear(offset: number): void {
    if ((offset > 0 && !this.canNextYear()) || (offset < 0 && !this.canPrevYear())) {
      return;
    }
    this.shown.update(current => new Date(current.getFullYear() + offset, current.getMonth(), 1));
  }

  protected openMonths(): void {
    this.view.set('months');
  }

  protected pickMonth(month: CalendarMonth): void {
    if (month.disabled) {
      return;
    }
    this.shown.update(current => new Date(current.getFullYear(), month.index, 1));
    this.view.set('days');
  }

  protected pickDay(cell: CalendarCell): void {
    if (!cell.disabled) {
      this.dateChange.emit(cell.date);
    }
  }

  protected goToday(): void {
    this.dateChange.emit(startOfDay(this.maxDate()));
  }
}
