import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { ClinicalParamsService } from '../../shared/clinical-rules/clinical-params.service';
import { AiAssistantService } from '../../shared/services/ai-assistant.service';
import { AssistantEditorController } from '../../shared/services/assistant-editor-controller.service';
import { ClinicalParamsEditorComponent, PARAM_FIELDS } from './clinical-params-editor.component';

describe('ClinicalParamsEditorComponent', () => {
  let fixture: ComponentFixture<ClinicalParamsEditorComponent>;
  let service: jasmine.SpyObj<ClinicalParamsService>;
  let closePanel: jasmine.Spy;
  let saved: jasmine.Spy;
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const settle = async (): Promise<void> => {
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const type = async (id: string, value: string): Promise<void> => {
    const input = el().querySelector(`#${id}`) as HTMLInputElement;

    input.value = value;
    input.dispatchEvent(new Event('input'));
    await settle();
  };
  const controller = (): AssistantEditorController => TestBed.inject(AssistantEditorController);
  const ids = (): string[] =>
    controller()
      .active()
      ?.actions()
      .map(a => a.id) ?? [];

  const open = async (): Promise<void> => {
    service = jasmine.createSpyObj('ClinicalParamsService', ['readRaw', 'save']);
    service.readRaw.and.resolveTo({ corteEmMetaPct: 90, fatorPesoAjustado: 0.25 });
    service.save.and.resolveTo({});
    closePanel = jasmine.createSpy('closePanel');
    saved = jasmine.createSpy('saved');
    TestBed.configureTestingModule({
      providers: [
        { provide: ClinicalParamsService, useValue: service },
        { provide: AiAssistantService, useValue: { closePanel } },
      ],
    });
    fixture = TestBed.createComponent(ClinicalParamsEditorComponent);
    fixture.componentRef.setInput('hospitalId', 3);
    fixture.componentRef.setInput('saved', saved);
    fixture.detectChanges();
    await settle();
  };

  it('mostra um card por parâmetro, com o valor vigente em vírgula, e o salvar nasce oculto', async () => {
    await open();

    expect(el().querySelectorAll('app-field-card').length).toBe(PARAM_FIELDS.length);
    expect((el().querySelector('#param-corteEmMetaPct') as HTMLInputElement).value).toBe('90');
    expect((el().querySelector('#param-fatorPesoAjustado') as HTMLInputElement).value).toBe('0,25');
    expect(ids()).toEqual([]);
  });

  it('só o que mudou é enviado; salvar avisa e fecha o painel', async () => {
    await open();
    await type('param-corteEmMetaPct', '85');

    expect(ids()).toEqual(['save']);
    controller().run('save');
    await settle();

    expect(service.save).toHaveBeenCalledWith(3, { corteEmMetaPct: 85 });
    expect(saved).toHaveBeenCalledWith();
    expect(closePanel).toHaveBeenCalledWith();
  });

  it('valor que não é número ou recusa do servidor mostram o aviso e mantêm o painel', async () => {
    await open();
    await type('param-corteEmMetaPct', 'abc');
    controller().run('save');
    await settle();

    expect(el().querySelector('[role="alert"]')?.textContent).toContain('Não foi possível salvar');
    expect(service.save).not.toHaveBeenCalled();
    await type('param-corteEmMetaPct', '85');
    service.save.and.rejectWith(new Error('400'));
    controller().run('save');
    await settle();

    expect(el().querySelector('[role="alert"]')).not.toBeNull();
    expect(closePanel).not.toHaveBeenCalled();
  });

  it('falha ao carregar avisa', async () => {
    service = jasmine.createSpyObj('ClinicalParamsService', ['readRaw', 'save']);
    service.readRaw.and.rejectWith(new Error('x'));
    TestBed.configureTestingModule({
      providers: [
        { provide: ClinicalParamsService, useValue: service },
        { provide: AiAssistantService, useValue: { closePanel: (): void => undefined } },
      ],
    });
    fixture = TestBed.createComponent(ClinicalParamsEditorComponent);
    fixture.componentRef.setInput('hospitalId', 3);
    fixture.detectChanges();
    await settle();

    expect(el().querySelector('[role="alert"]')?.textContent).toContain('Não foi possível carregar');
  });
});
