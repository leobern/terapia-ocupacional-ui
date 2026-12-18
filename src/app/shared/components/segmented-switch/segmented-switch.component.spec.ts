import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { SegmentedSwitchComponent } from './segmented-switch.component';

describe('SegmentedSwitchComponent', () => {
  let fixture: ComponentFixture<SegmentedSwitchComponent>;
  const buttons = (): HTMLButtonElement[] => Array.from(fixture.nativeElement.querySelectorAll('button'));

  beforeEach(() => {
    fixture = TestBed.createComponent(SegmentedSwitchComponent);
    fixture.componentRef.setInput('options', [
      { label: 'Meus', value: 'mine' },
      { label: 'Todos', value: 'all' },
    ]);
    fixture.componentRef.setInput('value', 'mine');
    fixture.componentRef.setInput('ariaLabel', 'Pacientes');
    fixture.detectChanges();
  });

  it('marca só a opção ativa e emite a escolhida', () => {
    const chosen: string[] = [];

    fixture.componentInstance.valueChange.subscribe(v => chosen.push(v));

    expect(buttons().map(b => b.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
    expect(buttons()[0].className).toContain('segmented__option--on');

    buttons()[1].click();

    expect(chosen).toEqual(['all']);
  });
});
