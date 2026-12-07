import { ComponentFixture, TestBed } from '@angular/core/testing';

import { DailyAdequacy } from './adequacy.models';
import { AdequacySummaryComponent, adequacyTone } from './adequacy-summary.component';

const AVAILABLE: DailyAdequacy = {
  calories: { intake: 2000, percent: 107, target: 1875 },
  protein: { intake: 82.5, percent: 73, target: 112.5 },
  sources: { food: null, infusion: null },
  status: 'available',
  targets: {
    calorimetry: null,
    formula: 'simplified',
    kcalPerDay: 1875,
    kcalPerKg: 25,
    proteinPerDay: 112.5,
    proteinPerKg: 1.5,
    referenceWeight: { kg: 75, kind: 'current' },
  },
};

function render(adequacy: DailyAdequacy): HTMLElement {
  const fixture: ComponentFixture<AdequacySummaryComponent> = TestBed.createComponent(AdequacySummaryComponent);

  fixture.componentRef.setInput('adequacy', adequacy);
  fixture.detectChanges();

  return fixture.nativeElement as HTMLElement;
}

describe('AdequacySummaryComponent', () => {
  it('mostra aporte e "N% da meta (valor)" com barra limitada a 100%', () => {
    const el = render(AVAILABLE);
    const bars = Array.from(el.querySelectorAll('[role="progressbar"]'));

    expect(el.textContent).toContain('2.000 kcal');
    expect(el.textContent).toContain('107% da meta (1.875 kcal)');
    expect(el.textContent).toContain('82,5 g');
    expect(el.textContent).toContain('73% da meta (112,5 g)');
    expect(bars.map(b => b.getAttribute('aria-valuenow'))).toEqual(['100', '73']);
  });

  it('sem meta orienta a definir no Plano, sem percentual', () => {
    const el = render({ reason: 'no-target', status: 'unavailable' });

    expect(el.textContent).toContain('Defina as metas nutricionais para realizar a prescrição do paciente.');

    expect(el.querySelector('[role="progressbar"]')).toBeNull();
  });

  it('sem conexão fica indisponível', () => {
    expect(render({ reason: 'offline', status: 'unavailable' }).textContent).toContain('sem conexão');
  });

  it('nada recebido registrado no dia vira uma frase, não "0 kcal · 0% da meta"', () => {
    const el = render({
      ...AVAILABLE,
      calories: { intake: 0, percent: 0, target: 1875 },
      protein: { intake: 0, percent: 0, target: 112.5 },
    });

    expect(el.textContent).toContain('Prescrição de hoje ainda não registrada.');
    expect(el.querySelector('[role="progressbar"]')).toBeNull();
  });

  describe('cor da barra pela adequação', () => {
    it('50% ou mais: verde no calórico e azul no proteico; 20–49 amarelo; 1–19 vermelho; 0 cinza', () => {
      expect([100, 50, 49, 20, 19, 1, 0].map(adequacyTone)).toEqual([
        'ok',
        'ok',
        'warn',
        'warn',
        'alert',
        'alert',
        'none',
      ]);
    });

    it('a barra leva a faixa de cada nutriente', () => {
      const el = render({
        calories: { intake: 900, percent: 60, target: 1500 },
        protein: { intake: 10, percent: 15, target: 60 },
        status: 'available',
      } as unknown as DailyAdequacy);
      const tones = Array.from(el.querySelectorAll('.adequacy__bar')).map(b => b.getAttribute('data-tone'));

      expect(tones).toEqual(['ok', 'alert']);
    });
  });
});
