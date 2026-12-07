import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { AiAssistantService } from '../../services/ai-assistant.service';
import { AssistantEditorController } from '../../services/assistant-editor-controller.service';
import {
  RECORD_FORM_EMPTY_HINT,
  RECORD_FORM_FAILED_HINT,
  type RecordField,
  RecordFormComponent,
  RecordFormError,
} from './record-form.component';

const FIELDS: readonly RecordField[] = [
  { id: 'name', kind: 'text', label: 'Nome' },
  { id: 'notes', kind: 'area', label: 'Observações' },
  {
    id: 'sex',
    kind: 'select',
    label: 'Sexo',
    options: [
      { label: 'Feminino', value: 'F' },
      { label: 'Masculino', value: 'M' },
    ],
  },
  {
    id: 'tags',
    kind: 'multi',
    label: 'Etiquetas',
    options: [
      { label: 'A', value: 'a' },
      { label: 'B', value: 'b' },
    ],
  },
];

describe('RecordFormComponent', () => {
  let fixture: ComponentFixture<RecordFormComponent>;
  let submit: jasmine.Spy;
  let closePanel: jasmine.Spy;
  let run: (action: string) => void;

  function setup(fields: RecordField[] | (() => RecordField[]) = [...FIELDS], initial = {}): void {
    submit = jasmine.createSpy('submit').and.resolveTo();
    closePanel = jasmine.createSpy('closePanel');
    TestBed.configureTestingModule({
      providers: [{ provide: AiAssistantService, useValue: { closePanel } }],
    });
    const controller = TestBed.inject(AssistantEditorController);

    spyOn(controller, 'attach').and.callFake(options => {
      run = options.run;

      return (): void => undefined;
    });
    fixture = TestBed.createComponent(RecordFormComponent);
    fixture.componentRef.setInput('fields', fields);
    fixture.componentRef.setInput('initial', initial);
    fixture.componentRef.setInput('submitLabel', 'Salvar');
    fixture.componentRef.setInput('submit', submit);
    fixture.detectChanges();
  }

  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const settle = async (): Promise<void> => {
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const type = (id: string, text: string): void => {
    const input = el().querySelector<HTMLInputElement>(`#rf-${id}`);

    if (input === null) {
      throw new Error(`campo ${id}`);
    }
    input.value = text;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };

  it('sem nenhum dado, avisa e não salva', async () => {
    setup();
    run('save');
    await settle();

    expect(submit).not.toHaveBeenCalled();
    expect(el().textContent).toContain(RECORD_FORM_EMPTY_HINT);
  });

  it('um único campo basta; envia só o que foi preenchido e fecha o painel', async () => {
    setup();
    type('name', '  Maria ');
    run('save');
    await settle();

    expect(submit).toHaveBeenCalledOnceWith({ name: 'Maria' });
    expect(closePanel).toHaveBeenCalledWith();
  });

  it('seleção múltipla junta os valores marcados', async () => {
    setup();
    for (const option of ['tags:a', 'tags:b', 'tags:a']) {
      el().querySelector<HTMLInputElement>(`[data-option="${option}"]`)?.click();
    }
    fixture.detectChanges();
    run('save');
    await settle();

    expect(submit).toHaveBeenCalledOnceWith({ tags: 'b' });
  });

  it('valores iniciais entram no envio e lista de campos pode ser função', async () => {
    setup(() => [...FIELDS], { name: 'Ana' });
    run('save');
    await settle();

    expect(submit).toHaveBeenCalledOnceWith({ name: 'Ana' });
  });

  it('erro de validação mostra a mensagem e mantém o painel aberto', async () => {
    setup();
    type('name', 'x');
    submit.and.rejectWith(new RecordFormError('Nome inválido.'));
    run('save');
    await settle();

    expect(el().textContent).toContain('Nome inválido.');
    expect(closePanel).not.toHaveBeenCalled();
  });

  it('falha desconhecida mostra a mensagem padrão', async () => {
    setup();
    type('name', 'x');
    submit.and.rejectWith(new Error('boom'));
    run('save');
    await settle();

    expect(el().textContent).toContain(RECORD_FORM_FAILED_HINT);
  });

  it('seleção por rótulo guarda o valor da opção', async () => {
    setup();
    const component = fixture.componentInstance as unknown as {
      pick(field: RecordField, label: string): void;
      selectedLabel(field: RecordField): string;
    };

    component.pick(FIELDS[2], 'Masculino');

    expect(component.selectedLabel(FIELDS[2])).toBe('Masculino');
    component.pick(FIELDS[2], 'Inexistente');
    run('save');
    await settle();

    expect(submit).not.toHaveBeenCalled();
  });

  it('erro sem mensagem mostra a padrão', async () => {
    setup();
    type('name', 'x');
    submit.and.rejectWith(new RecordFormError());
    run('save');
    await settle();

    expect(el().textContent).toContain(RECORD_FORM_FAILED_HINT);
  });

  it('segundo toque enquanto grava é ignorado', async () => {
    setup();
    type('name', 'x');
    submit.and.returnValue(new Promise<void>(() => undefined));
    run('save');
    run('save');
    await Promise.resolve();

    expect(submit).toHaveBeenCalledTimes(1);
  });

  it('o atalho de salvar só existe com algum campo preenchido', () => {
    setup();
    const actions = (TestBed.inject(AssistantEditorController).attach as jasmine.Spy).calls.mostRecent().args[0]
      .actions as () => unknown[];

    expect(actions()).toEqual([]);
    type('name', 'Ana');

    expect(actions().length).toBe(1);
  });

  it('na edição o atalho de salvar só aparece ao inserir um campo novo ou editar um preenchido', () => {
    setup(() => [...FIELDS], { name: 'Ana', notes: 'Algo' });
    const actions = (TestBed.inject(AssistantEditorController).attach as jasmine.Spy).calls.mostRecent().args[0]
      .actions as () => unknown[];

    expect(actions()).toEqual([]);
    type('name', 'Ana Maria');

    expect(actions().length).toBe(1);
    type('name', 'Ana');

    expect(actions()).toEqual([]);
    type('notes', 'Novo');

    expect(actions().length).toBe(1);
  });

  it('campos de metade da linha ficam lado a lado', () => {
    setup([
      { half: true, id: 'a', kind: 'text', label: 'A' },
      { half: true, id: 'b', kind: 'text', label: 'B' },
      { id: 'c', kind: 'text', label: 'C' },
    ]);
    const cells = el().querySelectorAll('.rf__cell');

    expect(cells[0].classList).toContain('rf__cell--half');
    expect(cells[1].classList).toContain('rf__cell--half');
    expect(cells[2].classList).not.toContain('rf__cell--half');
  });

  it('campo de seleção sem opções não quebra', () => {
    setup([{ id: 'x', kind: 'select', label: 'X' }]);

    expect(el().querySelector('#rf-x')).not.toBeNull();
  });
});
