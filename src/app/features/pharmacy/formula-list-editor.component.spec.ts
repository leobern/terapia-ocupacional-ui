import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { AssistantEditorController } from '../../shared/services/assistant-editor-controller.service';
import { FormulaListEditorComponent } from './formula-list-editor.component';
import { Formula } from './formulas.models';

const formula = (id: string, name: string, standardized = false): Formula => ({
  category: 'enteral',
  fiber: null,
  gluten: null,
  id,
  kcalPerMl: 1,
  lactose: null,
  manufacturer: null,
  name,
  packaging: null,
  presentation: null,
  proteinPerMl: null,
  route: null,
  standardized,
  sucrose: null,
  unit: 'ml',
});

describe('FormulaListEditorComponent', () => {
  let fixture: ComponentFixture<FormulaListEditorComponent>;
  let standardize: jasmine.Spy<(ids: readonly string[]) => Promise<readonly string[]>>;
  let request: jasmine.Spy<(description: string) => Promise<void>>;

  const catalog = signal<readonly Formula[]>([]);
  const controller = (): AssistantEditorController => TestBed.inject(AssistantEditorController);
  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const text = (): string => root().textContent;
  const checks = (): HTMLButtonElement[] => Array.from(root().querySelectorAll('button[role=checkbox]'));
  const chips = (): string[] => (controller().active()?.actions() ?? []).map(action => action.label);
  const chip = (label: string): void => {
    const action = controller()
      .active()
      ?.actions()
      .find(item => item.label === label);

    controller().run(action?.id ?? 'inexistente');
    fixture.detectChanges();
  };
  const settle = async (): Promise<void> => {
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const create = async (initialText: string): Promise<void> => {
    fixture = TestBed.createComponent(FormulaListEditorComponent);
    fixture.componentRef.setInput('formulas', catalog.asReadonly());
    fixture.componentRef.setInput('standardize', standardize);
    fixture.componentRef.setInput('request', request);
    fixture.componentRef.setInput('initialText', initialText);
    fixture.detectChanges();
    await settle();
  };

  beforeEach(() => {
    standardize = jasmine.createSpy('standardize').and.resolveTo([]);
    request = jasmine.createSpy('request').and.resolveTo();
    catalog.set([formula('1', 'Diben'), formula('2', 'Fresubin Energy'), formula('3', 'Fresubin Original', true)]);
  });

  it('marca sozinho só o que não deixa dúvida e padroniza os marcados de uma vez', async () => {
    await create('Diben\nFresubin');

    expect(checks().map(c => c.getAttribute('aria-checked'))).toEqual(['true', 'false', 'true']);
    expect(text()).toContain('já padronizada');
    expect(text()).toContain('3 fórmulas encontradas no catálogo');
    expect(chips()).toEqual(['Padronizar 1 selecionada(s)']);

    checks()[1].click();
    fixture.detectChanges();

    expect(chips()).toEqual(['Padronizar 2 selecionada(s)']);
    chip('Padronizar 2 selecionada(s)');
    await settle();

    expect(standardize).toHaveBeenCalledWith(['1', '2']);
    expect(text()).toContain('2 fórmula(s) padronizada(s)');
  });

  it('com variantes, mostra a família com categoria e via, sem marcar nenhuma', async () => {
    catalog.set([
      { ...formula('1', 'Impact'), category: 'suplemento-oral', manufacturer: 'Nestlé', route: 'Oral/Sonda' },
      { ...formula('2', 'Impact 1.5'), manufacturer: 'Nestlé', route: 'Fechado' },
    ]);
    await create('impact');

    expect(checks().map(c => c.getAttribute('aria-checked'))).toEqual(['false', 'false']);
    expect(text()).toContain('Nestlé · Suplementos orais · Oral/Sonda');
    expect(text()).toContain('Nestlé · Enterais · Fechado');
    expect(chips()).toEqual([]);
  });

  it('uma fórmula já padronizada não sai da seleção ao clicar', async () => {
    await create('Fresubin Original');

    checks()[0].click();
    fixture.detectChanges();

    expect(checks()[0].getAttribute('aria-checked')).toBe('true');
  });

  it('desmarcar tira da seleção e falha ao salvar mostra o nome', async () => {
    standardize.and.resolveTo(['Fresubin Energy']);
    await create('Diben, Fresubin Energy');

    checks()[0].click();
    fixture.detectChanges();
    chip('Padronizar 1 selecionada(s)');
    await settle();

    expect(standardize).toHaveBeenCalledWith(['2']);
    expect(text()).toContain('Não foi possível salvar: Fresubin Energy');
  });

  it('o que não existe vira um pedido de inclusão', async () => {
    await create('Peptamen\nNutren');

    expect(text()).toContain('2 não encontradas no catálogo');
    expect(chips()).toEqual(['Pedir inclusão das não encontradas']);
    chip('Pedir inclusão das não encontradas');
    await settle();

    expect(request).toHaveBeenCalledWith('Fórmulas não encontradas no catálogo: Peptamen; Nutren');
    expect(text()).toContain('Pedido de inclusão enviado');
    expect(chips()).toEqual([]);
  });

  it('mistura de encontradas e não encontradas responde com as duas contagens', async () => {
    await create('Diben\nPeptamen');

    expect(text()).toContain('Encontrei 1 fórmula no catálogo e 1 eu não encontrei');
    expect(chips()).toEqual(['Padronizar 1 selecionada(s)', 'Pedir inclusão da não encontrada']);
  });

  it('só encontradas: a resposta não fala de não encontradas', async () => {
    await create('Diben');

    expect(text()).toContain('Encontrei 1 fórmula no catálogo. Você pode padronizar as encontradas.');
  });

  it('falha no envio do pedido avisa e mantém o chip', async () => {
    request.and.rejectWith(new Error('offline'));
    await create('Peptamen');

    chip('Pedir inclusão da não encontrada');
    await settle();

    expect(text()).toContain('Não foi possível enviar o pedido');
    expect(chips()).toEqual(['Pedir inclusão da não encontrada']);
  });

  it('vazio: sugere fórmulas do catálogo; clicar numa a coloca no campo e o chip vira "Buscar fórmulas"', async () => {
    await create('');

    expect(chips()).toEqual(['Diben', 'Fresubin Energy']);
    chip('Diben');

    expect((root().querySelector('textarea') as HTMLTextAreaElement).value).toBe('Diben');
    expect(chips()).toEqual(['Buscar fórmulas']);
  });

  it('com texto no campo, a sugestão acrescenta o nome em nova linha', async () => {
    await create('');
    controller().active()?.run('add:Diben');
    controller().active()?.run('add:Fresubin Energy');
    fixture.detectChanges();

    expect((root().querySelector('textarea') as HTMLTextAreaElement).value).toBe('Diben\nFresubin Energy');
  });

  it('digitando no card, o chip vira o CTA e a busca mostra o resultado', async () => {
    await create('');
    const area = root().querySelector('textarea') as HTMLTextAreaElement;

    area.value = 'Diben';
    area.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(chips()).toEqual(['Buscar fórmulas']);
    chip('Buscar fórmulas');

    expect(checks().length).toBe(1);
    expect(root().querySelector('.chat-message--user')?.textContent).toContain('Diben');
  });

  it('ação desconhecida e busca sem texto não fazem nada', async () => {
    await create('');
    controller().run('inexistente');
    chip('Buscar fórmulas');
    fixture.detectChanges();

    expect(checks().length).toBe(0);
    expect(root().querySelector('textarea')).not.toBeNull();
  });

  it('recebe os nomes pelo campo de mensagem do rodapé', async () => {
    await create('');

    expect(controller().message('Diben')).toBeTrue();
    fixture.detectChanges();

    expect(checks().length).toBe(1);
    fixture.destroy();

    expect(controller().active()).toBeNull();
  });
});
