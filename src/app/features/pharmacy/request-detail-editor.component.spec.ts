import { ComponentFixture, TestBed } from '@angular/core/testing';

import { AiAssistantService } from '../../shared/services/ai-assistant.service';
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
  const button = (label: string): HTMLButtonElement =>
    Array.from(el.querySelectorAll<HTMLButtonElement>('app-button button')).find(b =>
      b.textContent.includes(label),
    ) as HTMLButtonElement;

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

  it('tem Incluir fórmula (principal, à esquerda) e Não incluir (outline) no fim do conteúdo', async () => {
    await open();
    const buttons = Array.from(el.querySelectorAll('.request__actions app-button button'));

    expect(buttons.map(b => b.textContent.trim())).toEqual(['Incluir fórmula', 'Não incluir']);
    expect(buttons[1].className).toContain('button--outlined');
  });

  it('incluir grava a decisão e fecha o painel; não incluir grava false', async () => {
    await open();
    button('Incluir fórmula').click();
    await fixture.whenStable();

    expect(decide).toHaveBeenCalledWith(REQUEST, true);
    expect(closePanel).toHaveBeenCalledTimes(1);

    button('Não incluir').click();
    await fixture.whenStable();

    expect(decide).toHaveBeenCalledWith(REQUEST, false);
  });

  it('se a gravação falha, mostra o erro e mantém o painel aberto', async () => {
    await open();
    decide.and.rejectWith(new Error('x'));
    button('Incluir fórmula').click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Não foi possível registrar a decisão');
    expect(closePanel).not.toHaveBeenCalled();
  });

  it('sem poder decidir (offline), os botões ficam desabilitados', async () => {
    await open(false);

    expect(button('Incluir fórmula').disabled).toBeTrue();
    expect(button('Não incluir').disabled).toBeTrue();
  });

  it('enquanto grava, um segundo clique é ignorado', async () => {
    await open();
    decide.and.returnValue(new Promise(() => undefined));
    button('Incluir fórmula').click();
    fixture.detectChanges();
    (fixture.componentInstance as unknown as { choose(include: boolean): Promise<void> }).choose(false);

    expect(decide).toHaveBeenCalledTimes(1);
  });
});
