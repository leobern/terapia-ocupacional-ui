import { ComponentFixture, TestBed } from '@angular/core/testing';

import { AiAssistantService } from '../../shared/services/ai-assistant.service';
import { AssistantEditorController } from '../../shared/services/assistant-editor-controller.service';
import { FormulaRequest } from './formulas.models';
import { RequestDetailEditorComponent } from './request-detail-editor.component';

const REQUEST: FormulaRequest = {
  authorHasPhoto: false,
  authorId: null,
  authorName: 'Filippa Martins',
  authorSpecialty: 'Nutricionista',
  createdAt: new Date().toISOString(),
  description: 'Fresubin Energy 1.5 Drink, sabor baunilha',
  id: '4',
  status: 'PENDENTE',
};

describe('RequestDetailEditorComponent', () => {
  let fixture: ComponentFixture<RequestDetailEditorComponent>;
  let el: HTMLElement;
  let closePanel: jasmine.Spy;
  let decide: jasmine.Spy<(request: FormulaRequest, include: boolean) => Promise<void>>;
  const controller = (): AssistantEditorController => TestBed.inject(AssistantEditorController);
  const chips = (): string[] => (controller().active()?.actions() ?? []).map(action => action.label);
  const chip = (label: string): void => {
    controller().run((controller().active()?.actions() ?? []).find(action => action.label === label)?.id ?? 'x');
  };

  async function open(canDecide = true, request = REQUEST): Promise<void> {
    closePanel = jasmine.createSpy('closePanel');
    decide = jasmine.createSpy('decide').and.resolveTo();
    TestBed.configureTestingModule({
      imports: [RequestDetailEditorComponent],
      providers: [{ provide: AiAssistantService, useValue: { closePanel } }],
    });
    fixture = TestBed.createComponent(RequestDetailEditorComponent);
    fixture.componentRef.setInput('request', request);
    fixture.componentRef.setInput('canDecide', canDecide);
    fixture.componentRef.setInput('hospitalName', 'Hospital São Lucas');
    fixture.componentRef.setInput('decide', decide);
    el = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    await fixture.whenStable();
  }

  it('mostra quem pediu (nome, especialidade e quando), o hospital e a fórmula pedida', async () => {
    await open();
    const text = el.textContent.replace(/\s+/gu, ' ');

    expect(text).toContain('Filippa Martins');
    expect(text).toContain('Nutricionista · Hoje, ');
    expect(text).toContain('Hospital São Lucas');
    expect(text).toContain('Fresubin Energy 1.5 Drink, sabor baunilha');
  });

  it('sem especialidade mostra Não informada', async () => {
    await open(true, { ...REQUEST, authorSpecialty: null });

    expect(el.textContent).toContain('Não informada · ');
  });

  it('as decisões são chips: Incluir fórmula (principal) e Não incluir', async () => {
    await open();

    expect(chips()).toEqual(['Incluir fórmula', 'Não incluir']);
    expect(controller().active()?.actions()[0].primary).toBeTrue();
  });

  it('incluir grava a decisão e fecha o painel; não incluir grava false', async () => {
    await open();
    chip('Incluir fórmula');
    await fixture.whenStable();

    expect(decide).toHaveBeenCalledWith(REQUEST, true);
    expect(closePanel).toHaveBeenCalledTimes(1);

    chip('Não incluir');
    await fixture.whenStable();

    expect(decide).toHaveBeenCalledWith(REQUEST, false);
  });

  it('se a gravação falha, mostra o erro e mantém o painel aberto', async () => {
    await open();
    decide.and.rejectWith(new Error('x'));
    chip('Incluir fórmula');
    await fixture.whenStable();
    fixture.detectChanges();

    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Não foi possível registrar a decisão');
    expect(closePanel).not.toHaveBeenCalled();
  });

  it('sem poder decidir (offline), não há chips de decisão', async () => {
    await open(false);

    expect(chips()).toEqual([]);
  });

  it('enquanto grava, não há chips e um segundo toque é ignorado', async () => {
    await open();
    decide.and.returnValue(new Promise(() => undefined));
    chip('Incluir fórmula');
    fixture.detectChanges();

    expect(chips()).toEqual([]);
    chip('Não incluir');

    expect(decide).toHaveBeenCalledTimes(1);
  });
});
