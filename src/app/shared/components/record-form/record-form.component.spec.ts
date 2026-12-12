import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { AiAssistantService } from '../../services/ai-assistant.service';
import { AssistantEditorController } from '../../services/assistant-editor-controller.service';
import { FormAssistant, type FormAssistResult } from '../../services/form-assistant';
import {
  RECORD_FORM_AI_MARK,
  RECORD_FORM_ASSIST_BUSY,
  RECORD_FORM_ASSIST_FAILED,
  RECORD_FORM_ASSIST_NOTHING,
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

const AI_FIELDS: readonly RecordField[] = [
  { id: 'fullName', kind: 'text', label: 'Nome' },
  { check: value => (value === '01/01/2999' ? 'Data inválida.' : null), id: 'birthDate', kind: 'text', label: 'Data' },
  { id: 'bedNumber', kind: 'text', label: 'Leito' },
  { id: 'diagnosis', kind: 'area', label: 'Diagnóstico' },
  { id: 'doctor', kind: 'select', label: 'Médico', options: [{ label: 'Dra. Ana', value: '4' }] },
  { id: 'tags', kind: 'multi', label: 'Etiquetas', options: [{ label: 'A', value: 'a' }] },
];

describe('RecordFormComponent com preenchimento por IA (spec 002, US1)', () => {
  let fixture: ComponentFixture<RecordFormComponent>;
  let submit: jasmine.Spy;
  let fill: jasmine.Spy;
  let warmUp: jasmine.Spy;
  let controller: AssistantEditorController;

  function setup(formId: string | null = 'cadastrar-paciente', saved: Record<string, unknown> = {}): void {
    submit = jasmine.createSpy('submit').and.resolveTo();
    fill = jasmine.createSpy('fill');
    warmUp = jasmine.createSpy('warmUp');
    TestBed.configureTestingModule({
      providers: [
        { provide: AiAssistantService, useValue: { closePanel: jasmine.createSpy('closePanel') } },
        { provide: FormAssistant, useValue: { fill, warmUp } },
      ],
    });
    controller = TestBed.inject(AssistantEditorController);
    fixture = TestBed.createComponent(RecordFormComponent);
    fixture.componentRef.setInput('fields', AI_FIELDS);
    fixture.componentRef.setInput('submitLabel', 'Salvar');
    fixture.componentRef.setInput('submit', submit);
    if (formId !== null) {
      fixture.componentRef.setInput('formId', formId);
    }
    for (const [name, value] of Object.entries(saved)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
  }

  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const settle = async (): Promise<void> => {
    await new Promise(resolve => setTimeout(resolve));
    fixture.detectChanges();
  };
  const field = (id: string): HTMLInputElement => el().querySelector<HTMLInputElement>(`#rf-${id}`) as HTMLInputElement;
  const type = (id: string, text: string): void => {
    field(id).value = text;
    field(id).dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const answer = (
    values: FormAssistResult['values'],
    warnings: FormAssistResult['warnings'] = [],
  ): FormAssistResult => ({ values, version: '1', warnings });
  const say = async (text: string): Promise<void> => {
    controller.message(text);
    await settle();
  };
  const status = (): string => el().querySelector('[role="status"]')?.textContent ?? '';
  const marks = (): number => el().querySelectorAll('.rf__ai').length;
  const tip = (label: string): void => {
    Array.from(el().querySelectorAll<HTMLButtonElement>('button'))
      .find(button => button.textContent.trim() === label)
      ?.click();
    fixture.detectChanges();
  };

  it('acorda o serviço ao abrir', () => {
    setup();

    expect(warmUp).toHaveBeenCalledOnceWith('cadastrar-paciente');
  });

  it('sem formId não há preenchimento por IA nem aquecimento', () => {
    setup(null);

    expect(warmUp).not.toHaveBeenCalled();
    expect(controller.active()?.send).toBeUndefined();
    expect(el().querySelector('[role="status"]')).toBeNull();
  });

  it('preenche, converte a data, marca com texto e não salva nada', async () => {
    setup();
    fill.and.resolveTo(answer({ birthDate: '1958-03-03', doctor: '4', fullName: 'Maria da Silva' }));

    await say('Maria da Silva, nascida em 3 de março de 1958');

    expect(field('fullName').value).toBe('Maria da Silva');
    expect(field('birthDate').value).toBe('03/03/1958');
    expect(marks()).toBe(3);
    expect(el().textContent).toContain(RECORD_FORM_AI_MARK);
    expect(status()).toContain('3 campos preenchidos pela IA');
    expect(status()).toContain('Você disse: “Maria da Silva, nascida em 3 de março de 1958”');
    expect(submit).not.toHaveBeenCalled();
  });

  it('anuncia que está entendendo e segura a mensagem seguinte no campo', async () => {
    setup();
    fill.and.returnValue(new Promise<FormAssistResult>(() => undefined));

    await say('leito 3');

    expect(status()).toContain(RECORD_FORM_ASSIST_BUSY);
    expect(controller.message('leito 4')).toBeFalse();
    expect(fill).toHaveBeenCalledTimes(1);
  });

  it('não troca em silêncio o que já foi digitado; o profissional aceita ou mantém', async () => {
    setup();
    type('bedNumber', '7');
    type('fullName', 'Ana');
    fill.and.resolveTo(answer({ bedNumber: '14', fullName: 'Maria' }));

    await say('Maria, leito 14');

    expect(field('bedNumber').value).toBe('7');
    expect(status()).toContain('2 campos já preenchidos têm outro valor');
    expect(el().textContent).toContain('A IA entendeu “14”');

    tip('Usar o valor da IA');

    expect(field('fullName').value).toBe('Maria');
    expect(marks()).toBe(1);
    tip('Manter o atual');

    expect(field('bedNumber').value).toBe('7');
    expect(el().querySelector('.rf__suggestion')).toBeNull();
  });

  it('o que já está salvo no paciente só troca com aceite', async () => {
    setup('alterar-paciente', {
      fields: [{ id: 'healthInsurance', kind: 'text', label: 'Convênio' }],
      initial: { healthInsurance: 'Unimed' },
    });
    fill.and.resolveTo(answer({ healthInsurance: 'Cassi' }));

    await say('convênio Cassi');

    expect(field('healthInsurance').value).toBe('Unimed');

    tip('Usar o valor da IA');

    expect(field('healthInsurance').value).toBe('Cassi');
    expect(submit).not.toHaveBeenCalled();
  });

  it('editar o campo da IA tira a marca', async () => {
    setup();
    fill.and.resolveTo(answer({ bedNumber: '14' }));
    await say('leito 14');

    type('bedNumber', '15');

    expect(marks()).toBe(0);
  });

  it('valor inválido da IA aponta o erro no campo pela regra do cadastro manual', async () => {
    setup();
    fill.and.resolveTo(answer({ birthDate: '2999-01-01' }));

    await say('nasceu em 2999');

    expect(el().textContent).toContain('Data inválida.');
    type('birthDate', '01/01/2999');

    expect(el().textContent).not.toContain('Data inválida.');
  });

  it('descarta o que o formulário não oferece', async () => {
    setup();
    fill.and.resolveTo(
      answer({ bedNumber: '  ', doctor: '99', inventado: 'x', tags: 'a', unit: [] as unknown as string }),
    );

    await say('x');

    expect(marks()).toBe(0);
    expect(status()).toContain(RECORD_FORM_ASSIST_NOTHING);
    expect(status()).not.toContain('campo preenchido');
  });

  it('número vira texto e o singular é anunciado', async () => {
    setup();
    fill.and.resolveTo(answer({ bedNumber: 8 as unknown as string }));

    await say('leito 8');

    expect(field('bedNumber').value).toBe('8');
    expect(status()).toContain('1 campo preenchido pela IA');
  });

  it('mostra os avisos no campo e no ditado', async () => {
    setup();
    type('bedNumber', '2');
    fill.and.resolveTo(
      answer({ bedNumber: '8' }, [
        { code: 'NOME_AMBIGUO', field: 'doctor' },
        { code: 'CONFIRA_CORRECAO', field: null },
      ]),
    );

    await say('leito 8');

    expect(el().textContent).toContain('serve para mais de uma opção');
    expect(status()).toContain('confira os campos');
    expect(status()).toContain('1 campo já preenchido tem outro valor');
  });

  for (const [caso, resultado] of [
    ['rejeita', (): Promise<null> => Promise.reject(new Error('503'))],
    ['não consegue', (): Promise<null> => Promise.resolve(null)],
  ] as const) {
    it(`quando a IA ${caso}, o formulário fica como estava e o aviso aparece`, async () => {
      setup();
      type('fullName', 'Ana');
      fill.and.callFake(resultado);

      await say('x');

      expect(field('fullName').value).toBe('Ana');
      expect(status()).toContain(RECORD_FORM_ASSIST_FAILED);
    });
  }

  it('resposta que chega depois de o formulário fechar é descartada', async () => {
    setup();
    let resolve!: (result: FormAssistResult) => void;

    fill.and.returnValue(new Promise<FormAssistResult>(done => (resolve = done)));
    controller.message('leito 3');
    const signal = fill.calls.mostRecent().args[2] as AbortSignal;
    const component = fixture.componentInstance as unknown as { values: () => Record<string, string> };

    fixture.destroy();
    resolve(answer({ bedNumber: '3' }));
    await new Promise(done => setTimeout(done));

    expect(signal.aborted).toBeTrue();
    expect(component.values()).toEqual({});
  });
});
