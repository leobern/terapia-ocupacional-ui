import { ComponentFixture, TestBed } from '@angular/core/testing';

import { AiAssistantService } from '../../shared/services/ai-assistant.service';
import { AssistantEditorController } from '../../shared/services/assistant-editor-controller.service';
import { ApiSpy, createApiSpy } from './administration.testing';
import { AdministrationApi } from './administration-api';
import { RoleEditorComponent } from './role-editor.component';

describe('RoleEditorComponent', () => {
  let api: ApiSpy;
  let fixture: ComponentFixture<RoleEditorComponent>;
  let el: HTMLElement;
  let changed: jasmine.Spy;
  let closePanel: jasmine.Spy;

  beforeEach(() => {
    api = createApiSpy();
    changed = jasmine.createSpy('changed');
    closePanel = jasmine.createSpy('closePanel');
    TestBed.configureTestingModule({
      imports: [RoleEditorComponent],
      providers: [
        { provide: AdministrationApi, useValue: api },
        { provide: AiAssistantService, useValue: { closePanel } },
      ],
    });
    fixture = TestBed.createComponent(RoleEditorComponent);
    fixture.componentRef.setInput('personId', 7);
    fixture.componentRef.setInput('currentRole', 'MEDICO');
    fixture.componentRef.setInput('changed', changed);
    el = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  });

  const chip = (label: string): HTMLElement =>
    Array.from(el.querySelectorAll('.panel-chip')).find(c => c.textContent?.includes(label)) as HTMLElement;
  const save = (): void => TestBed.inject(AssistantEditorController).run('save');

  it('abre com o papel atual marcado', () => {
    expect(chip('Médico').getAttribute('aria-pressed')).toBe('true');
    expect(chip('Terapeuta').getAttribute('aria-pressed')).toBe('false');
  });

  it('muda o papel, avisa a tela e fecha o painel', async () => {
    chip('Terapeuta').click();
    save();
    await fixture.whenStable();

    expect(api.changeRole).toHaveBeenCalledWith(7, 'TERAPEUTA');
    expect(changed).toHaveBeenCalledWith();
    expect(closePanel).toHaveBeenCalledWith();
  });

  it('mostra o erro e mantém o painel aberto quando falha', async () => {
    api.changeRole.and.rejectWith({ status: 409 });
    save();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(el.querySelector('[role="alert"]')?.textContent).toContain('último administrador');
    expect(closePanel).not.toHaveBeenCalled();
  });

  it('o atalho verde de salvar só aparece quando o papel muda', () => {
    const actions = (): readonly unknown[] => TestBed.inject(AssistantEditorController).active()?.actions() ?? [];

    expect(actions()).toEqual([]);
    chip('Terapeuta').click();

    expect(actions()).toEqual([{ finish: true, id: 'save', label: 'Salvar papel' }]);
  });
});
