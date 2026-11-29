import { ComponentFixture, TestBed } from '@angular/core/testing';

import { NOW } from '../../home/professional-profile';
import { DailyEvolutionSource } from '../daily-record/daily-evolution-source';
import { DailyEvolution } from '../daily-record/daily-record.models';
import {
  EVOLUTIONS_EMPTY_TEXT,
  EVOLUTIONS_INVITE_TEXT,
  EVOLUTIONS_LOAD_FAILED_HINT,
  PatientEvolutionsComponent,
} from './patient-evolutions.component';

class FakeSource extends DailyEvolutionSource {
  /** Evolução por dia (`aaaa-mm-dd`); dia ausente = sem evolução. */
  byDay: Record<string, DailyEvolution> = {};
  fails = false;
  readonly loaded: string[] = [];

  load(patientId: string, day: string): Promise<DailyEvolution | null> {
    this.loaded.push(`${patientId}|${day}`);
    if (this.fails) {
      return Promise.reject(new Error('x'));
    }

    return Promise.resolve(this.byDay[day] ?? null);
  }

  save(): Promise<DailyEvolution> {
    return Promise.reject(new Error('não usado'));
  }
}

const evolution = (day: number, text: string, extra: Partial<DailyEvolution> = {}): DailyEvolution => ({
  at: new Date(2026, 4, day, 13, 33).toISOString(),
  author: 'Rafael Dutra Rabello Duarte',
  origin: 'manual',
  text,
  ...extra,
});

describe('PatientEvolutionsComponent', () => {
  let fixture: ComponentFixture<PatientEvolutionsComponent>;
  let source: FakeSource;

  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const text = (): string => el().textContent.replace(/\s+/gu, ' ');
  const cards = (): HTMLElement[] => Array.from(el().querySelectorAll<HTMLElement>('[data-testid="evolution-card"]'));
  const settle = async (): Promise<void> => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  beforeEach(() => {
    source = new FakeSource();
    TestBed.configureTestingModule({
      providers: [
        { provide: DailyEvolutionSource, useValue: source },
        { provide: NOW, useValue: (): Date => new Date(2026, 4, 28, 12, 0) },
      ],
    });
    fixture = TestBed.createComponent(PatientEvolutionsComponent);
    fixture.componentRef.setInput('patientId', 'p1');
    fixture.componentRef.setInput('day', new Date(2026, 4, 28));
  });

  it('sem evolução no dia, convida a registrar; lê só o dia escolhido', async () => {
    await settle();

    expect(text()).toContain(EVOLUTIONS_INVITE_TEXT);
    expect(source.loaded).toEqual(['p1|2026-05-28']);
  });

  it('tocar no convite avisa a tela para registrar a evolução', async () => {
    let created = 0;

    fixture.componentInstance.create.subscribe(() => created++);
    await settle();
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('app-empty-card button')?.click();

    expect(created).toBe(1);
  });

  it('em dia anterior (somente leitura) só informa que não há evolução, sem convite', async () => {
    fixture.componentRef.setInput('readOnly', true);
    await settle();

    expect(text()).toContain(EVOLUTIONS_EMPTY_TEXT);
    expect((fixture.nativeElement as HTMLElement).querySelector('app-empty-card')).toBeNull();
  });

  it('mostra um único card, o do dia escolhido, e troca ao mudar o dia', async () => {
    source.byDay = {
      '2026-05-26': evolution(26, 'Segunda.'),
      '2026-05-28': evolution(28, 'Primeira.'),
    };
    await settle();

    expect(cards().map(c => c.dataset['day'])).toEqual(['2026-05-28']);
    fixture.componentRef.setInput('day', new Date(2026, 4, 26));
    await settle();

    expect(cards().map(c => c.dataset['day'])).toEqual(['2026-05-26']);
    expect(text()).toContain('Segunda.');
  });

  it('mostra a evolução com os itens a reavaliar: vencida e dentro do prazo, sempre com texto', async () => {
    source.byDay['2026-05-28'] = evolution(28, 'Paciente em uso de GTT.', {
      reevaluations: [
        { dueAt: new Date(2026, 4, 28, 9, 0).toISOString(), id: 'r1', name: 'Diarreia' },
        { dueAt: new Date(2026, 4, 30, 9, 0).toISOString(), id: 'r2', name: 'Erosão da mucosa nasolabial' },
      ],
    });
    await settle();
    const tags = Array.from(el().querySelectorAll('[data-testid="reevaluation-status"]')).map(t =>
      t.textContent.trim(),
    );

    expect(text()).toContain('Rafael Dutra Rabello Duarte');
    expect(text()).toContain('28/05 às 13:33');
    expect(text()).toContain('Paciente em uso de GTT.');
    expect(text()).toContain('Avaliar');
    expect(text()).toContain('Diarreia');
    expect(text()).toContain('Última avaliação 28/05');
    expect(tags).toEqual(['Vencida', 'Prazo 30/05']);
    expect(el().querySelector('.evo__tag--overdue')).not.toBeNull();
  });

  it('evolução sem itens a reavaliar não mostra a lista "Avaliar"', async () => {
    source.byDay['2026-05-28'] = evolution(28, 'Estável.');
    await settle();

    expect(text()).toContain('Estável.');
    expect(el().querySelector('.evo__list')).toBeNull();
  });

  it('falha em todas as leituras informa em texto', async () => {
    source.fails = true;
    await settle();

    expect(text()).toContain(EVOLUTIONS_LOAD_FAILED_HINT);
  });

  it('a chave de atualização lê as evoluções de novo', async () => {
    await settle();
    fixture.componentRef.setInput('refreshKey', 1);
    await settle();

    expect(source.loaded.length).toBe(2);
  });
});
