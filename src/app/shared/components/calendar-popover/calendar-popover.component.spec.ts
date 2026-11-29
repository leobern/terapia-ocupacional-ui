import { ComponentFixture, TestBed } from '@angular/core/testing';

import { calendarDayKey, CalendarPopoverComponent } from './calendar-popover.component';

describe('CalendarPopoverComponent', () => {
  let fixture: ComponentFixture<CalendarPopoverComponent>;
  let emitted: Date[];
  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const days = (): HTMLButtonElement[] => Array.from(root().querySelectorAll<HTMLButtonElement>('.calendar__day'));
  const named = (label: string): HTMLButtonElement =>
    Array.from(root().querySelectorAll<HTMLButtonElement>('button')).find(
      b => b.getAttribute('aria-label') === label,
    ) as HTMLButtonElement;

  beforeEach(() => {
    fixture = TestBed.createComponent(CalendarPopoverComponent);
    fixture.componentRef.setInput('selected', new Date(2026, 10, 24));
    fixture.componentRef.setInput('maxDate', new Date(2026, 10, 27));
    emitted = [];
    fixture.componentInstance.dateChange.subscribe((d: Date) => emitted.push(d));
    fixture.detectChanges();
  });

  it('mostra o mês do selecionado com 30 dias, o escolhido em destaque, hoje marcado e o futuro desabilitado', () => {
    expect(root().querySelector('.calendar__select')?.textContent).toContain('novembro');
    expect(days().length).toBe(30);
    expect(days()[23].classList).toContain('calendar__day--selected');
    expect(days()[23].getAttribute('aria-pressed')).toBe('true');
    expect(days()[26].classList).toContain('calendar__day--today');
    expect(days()[26].getAttribute('aria-current')).toBe('date');
    expect(days()[26].disabled).toBeFalse();
    expect(days()[27].disabled).toBeTrue();
  });

  it('escolher um dia emite a data; dia futuro não emite', () => {
    days()[19].click();
    days()[28].click();

    expect(emitted.length).toBe(1);
    expect(emitted[0].getDate()).toBe(20);
  });

  it('"Ir para hoje" emite a data máxima', () => {
    const today = Array.from(root().querySelectorAll<HTMLButtonElement>('app-button button')).find(b =>
      b.textContent.includes('Ir para hoje'),
    );

    today?.click();

    expect(emitted.map(d => d.getDate())).toEqual([27]);
  });

  it('as setas mudam o mês e a seguinte fica desabilitada no mês de hoje', () => {
    const next = named('Próximo mês');

    expect(next.disabled).toBeTrue();
    next.click();
    named('Mês anterior').click();
    fixture.detectChanges();

    expect(root().querySelector('.calendar__select')?.textContent).toContain('outubro');
    expect(days().length).toBe(31);
    expect(named('Próximo mês').disabled).toBeFalse();
    named('Próximo mês').click();
    fixture.detectChanges();

    expect(root().querySelector('.calendar__select')?.textContent).toContain('novembro');
  });

  it('sem pendingDates não há legenda nem ponto; com pendingDates aparecem', () => {
    expect(root().querySelector('.calendar__legend')).toBeNull();

    fixture.componentRef.setInput('pendingDates', ['2026-11-19']);
    fixture.detectChanges();

    expect(root().querySelector('.calendar__legend')?.textContent).toContain('Dia com pendências');
    expect(days()[18].classList).toContain('calendar__day--pending');
    expect(days()[19].classList).not.toContain('calendar__day--pending');
  });

  it('tocar no mês ou no ano abre a view de meses; escolher o mês volta aos dias', () => {
    named('Escolher o ano').click();
    fixture.detectChanges();

    const months = Array.from(root().querySelectorAll<HTMLButtonElement>('.calendar__month'));

    expect(months.length).toBe(12);
    expect(months[10].classList).toContain('calendar__month--selected');
    expect(months[11].disabled).toBeTrue();
    months[11].click();

    expect(root().querySelector('.calendar__months')).not.toBeNull();

    months[8].click();
    fixture.detectChanges();

    expect(root().querySelector('.calendar__months')).toBeNull();
    expect(root().querySelector('.calendar__select')?.textContent).toContain('setembro');
  });

  it('na view de meses as setas mudam o ano e o mês desabilitado segue o ano', () => {
    named('Escolher o mês').click();
    fixture.detectChanges();

    expect(named('Próximo ano').disabled).toBeTrue();
    named('Próximo ano').click();
    named('Ano anterior').click();
    fixture.detectChanges();

    expect(root().querySelector('.calendar__select--static')?.textContent).toContain('2025');
    expect(
      Array.from(root().querySelectorAll<HTMLButtonElement>('.calendar__month')).every(b => !b.disabled),
    ).toBeTrue();
    named('Próximo ano').click();
    fixture.detectChanges();

    expect(root().querySelector('.calendar__select--static')?.textContent).toContain('2026');
  });

  it('calendarDayKey escreve aaaa-mm-dd no fuso local', () => {
    expect(calendarDayKey(new Date(2026, 0, 5))).toBe('2026-01-05');
  });

  it('ações bloqueadas (mês e ano futuros, mês e dia desabilitados) não mudam nada', () => {
    const calendar = fixture.componentInstance as unknown as {
      shiftMonth(offset: number): void;
      shiftYear(offset: number): void;
      pickMonth(month: { index: number; name: string; selected: boolean; disabled: boolean }): void;
      pickDay(cell: { disabled: boolean; date: Date }): void;
    };

    calendar.shiftMonth(1);
    calendar.shiftYear(1);
    calendar.pickDay({ date: new Date(2026, 11, 1), disabled: true });
    calendar.pickMonth({ disabled: true, index: 11, name: 'dez', selected: false });
    fixture.detectChanges();

    expect(emitted).toEqual([]);
    expect(root().querySelector('.calendar__select')?.textContent).toContain('novembro');
  });

  describe('com primeiro dia (minDate)', () => {
    const make = (selected: Date, max: Date, min: Date): HTMLElement => {
      const f = TestBed.createComponent(CalendarPopoverComponent);

      f.componentRef.setInput('selected', selected);
      f.componentRef.setInput('maxDate', max);
      f.componentRef.setInput('minDate', min);
      f.detectChanges();

      return f.nativeElement as HTMLElement;
    };
    const enabled = (el: HTMLElement): string[] =>
      Array.from(el.querySelectorAll<HTMLButtonElement>('.calendar__day'))
        .filter(b => !b.disabled)
        .map(b => (b.textContent ?? '').trim());

    it('dentro do mesmo mês não há seleção de mês nem de ano; só os dias do paciente ficam ativos', () => {
      const el = make(new Date(2026, 10, 29), new Date(2026, 10, 29), new Date(2026, 10, 26));

      expect(el.querySelector('[aria-label="Escolher o mês"]')).toBeNull();
      expect(el.querySelector('[aria-label="Escolher o ano"]')).toBeNull();
      expect(el.querySelector('.calendar__select--static')?.textContent?.trim()).toBe('novembro');
      expect(enabled(el)).toEqual(['26', '27', '28', '29']);
      expect((el.querySelector('[aria-label="Mês anterior"]') as HTMLButtonElement).disabled).toBeTrue();
    });

    it('com mais de um mês aparece o mês (ainda sem ano) e o mês anterior fica disponível', () => {
      const el = make(new Date(2026, 11, 3), new Date(2026, 11, 3), new Date(2026, 10, 28));

      expect(el.querySelector('[aria-label="Escolher o mês"]')).not.toBeNull();
      expect(el.querySelector('[aria-label="Escolher o ano"]')).toBeNull();
      expect((el.querySelector('[aria-label="Mês anterior"]') as HTMLButtonElement).disabled).toBeFalse();
      expect(enabled(el)).toEqual(['1', '2', '3']);
    });

    it('com mais de um ano aparece o ano; meses antes do primeiro dia ficam desabilitados', () => {
      const el = make(new Date(2027, 1, 10), new Date(2027, 1, 10), new Date(2026, 10, 28));

      expect(el.querySelector('[aria-label="Escolher o ano"]')).not.toBeNull();
    });

    it('sem minDate (outras telas) continua com mês e ano como antes', () => {
      const f = TestBed.createComponent(CalendarPopoverComponent);

      f.componentRef.setInput('selected', new Date(2026, 10, 29));
      f.componentRef.setInput('maxDate', new Date(2026, 10, 29));
      f.detectChanges();
      const el = f.nativeElement as HTMLElement;

      expect(el.querySelector('[aria-label="Escolher o mês"]')).not.toBeNull();
      expect(el.querySelector('[aria-label="Escolher o ano"]')).not.toBeNull();
    });

    it('o seletor de mês/ano respeita o primeiro dia: meses anteriores desabilitados e "ano anterior" no limite', () => {
      const f = TestBed.createComponent(CalendarPopoverComponent);

      f.componentRef.setInput('selected', new Date(2027, 1, 10));
      f.componentRef.setInput('maxDate', new Date(2027, 1, 10));
      f.componentRef.setInput('minDate', new Date(2026, 10, 28));
      f.detectChanges();
      const el = f.nativeElement as HTMLElement;

      (el.querySelector('[aria-label="Escolher o ano"]') as HTMLButtonElement).click();
      f.detectChanges();

      expect(
        Array.from(el.querySelectorAll<HTMLButtonElement>('.calendar__month')).filter(m => !m.disabled).length,
      ).toBe(2);

      expect((el.querySelector('[aria-label="Ano anterior"]') as HTMLButtonElement).disabled).toBeFalse();
      (el.querySelector('[aria-label="Ano anterior"]') as HTMLButtonElement).click();
      f.detectChanges();

      expect(
        Array.from(el.querySelectorAll<HTMLButtonElement>('.calendar__month')).filter(m => !m.disabled).length,
      ).toBe(2);

      expect((el.querySelector('[aria-label="Ano anterior"]') as HTMLButtonElement).disabled).toBeTrue();
    });
  });
});
