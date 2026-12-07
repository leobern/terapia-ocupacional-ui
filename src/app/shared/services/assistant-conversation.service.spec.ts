import { TestBed } from '@angular/core/testing';

import { AssistantConversationService } from './assistant-conversation.service';
import { type ConversationDefinition, ConversationStepError } from './screen-actions.service';

describe('AssistantConversationService', () => {
  let service: AssistantConversationService;
  let submit: jasmine.Spy;
  const settle = (): Promise<void> => new Promise(resolve => setTimeout(resolve));
  const definition = (): ConversationDefinition => ({
    errorMessage: 'falhou',
    skipLabel: 'Pular',
    steps: [
      { id: 'a', parse: raw => (raw === 'ok' ? { value: 'OK' } : { error: 'erro a' }), prompt: 'pergunta a' },
      { id: 'b', optional: true, parse: raw => ({ value: raw }), prompt: 'pergunta b' },
    ],
    submit: values => submit(values),
    successMessage: 'pronto',
    title: 'Teste',
  });

  beforeEach(() => {
    submit = jasmine.createSpy('submit').and.resolveTo();
    service = TestBed.inject(AssistantConversationService);
  });

  it('ignores answers before it starts, and exposes empty state', () => {
    service.answer('x');
    service.skip();
    service.retry();

    expect(service.messages()).toEqual([]);
    expect(service.options()).toEqual([]);
    expect(service.skipLabel()).toBe('');
  });

  it('repeats a question after an invalid answer, then advances and submits', async () => {
    service.start(definition());
    service.answer('nope');

    expect(service.messages().map(m => m.text)).toEqual(['pergunta a', 'nope', 'erro a', 'pergunta a']);
    service.answer('ok');

    expect(service.canSkip()).toBeTrue();
    expect(service.skipLabel()).toBe('Pular');
    service.skip();
    await settle();

    expect(submit).toHaveBeenCalledOnceWith({ a: 'OK', b: '' });
    expect(service.messages().at(-1)).toEqual({ role: 'assistant', text: 'pronto', tone: 'success' });
    expect(service.currentStep()).toBeNull();
  });

  it('ignores answers while submitting', async () => {
    let release!: () => void;

    submit.and.returnValue(
      new Promise<void>(resolve => {
        release = resolve;
      }),
    );
    service.start(definition());
    service.answer('ok');
    service.answer('');

    expect(service.submitting()).toBeTrue();
    service.answer('x');
    service.retry();
    release();
    await settle();

    expect(submit).toHaveBeenCalledTimes(1);
    expect(service.submitting()).toBeFalse();
  });

  it('a step error for an unknown step is a generic failure', async () => {
    submit.and.rejectWith(new ConversationStepError('zzz', 'x'));
    service.start(definition());
    service.answer('ok');
    service.answer('');
    await settle();

    expect(service.canRetry()).toBeTrue();
    expect(service.messages().at(-1)).toEqual({ role: 'assistant', text: 'falhou', tone: 'error' });
  });

  it('reset during a pending submit discards its result', async () => {
    let release!: () => void;

    submit.and.returnValue(
      new Promise<void>(resolve => {
        release = resolve;
      }),
    );
    service.start(definition());
    service.answer('ok');
    service.answer('');
    service.reset();
    release();
    await settle();

    expect(service.messages()).toEqual([]);
    expect(service.finished()).toBeFalse();
  });

  it('reset during a pending failing submit discards the error', async () => {
    let fail!: () => void;

    submit.and.returnValue(
      new Promise<void>((_, reject) => {
        fail = (): void => reject(new Error('x'));
      }),
    );
    service.start(definition());
    service.answer('ok');
    service.answer('');
    service.reset();
    fail();
    await settle();

    expect(service.canRetry()).toBeFalse();
  });

  it('skips conditional steps whose `when` is false and asks them when it is true', async () => {
    const conditional = (): ConversationDefinition => ({
      ...definition(),
      steps: [
        { id: 'a', parse: raw => ({ value: raw }), prompt: 'pergunta a' },
        { id: 'b', parse: raw => ({ value: raw }), prompt: 'pergunta b', when: values => values['a'] === 'sim' },
      ],
    });

    service.start(conditional());
    service.answer('não');
    await settle();

    expect(submit).toHaveBeenCalledOnceWith({ a: 'não' });

    service.start(conditional());
    service.answer('sim');

    expect(service.currentStep()?.id).toBe('b');
  });

  describe('pensando, resumo, atalho e volta a uma etapa', () => {
    const flowDefinition = (): ConversationDefinition => ({
      errorMessage: 'falhou',
      skipLabel: 'Pular',
      steps: [
        { id: 'a', parse: raw => ({ value: raw }), prompt: 'pergunta a' },
        {
          id: 'b',
          jumpTo: { label: 'Ir ao fim', stepId: 'fim' },
          optional: true,
          parse: raw => ({ value: raw }),
          prompt: 'pergunta b',
        },
        {
          id: 'fim',
          options: [
            { label: 'Salvar', primary: true, value: 'save' },
            { label: 'Mais', value: 'more' },
          ],
          parse: raw => ({ value: raw === 'Mais' ? 'more' : 'save' }),
          prompt: 'confirma?',
          rewind: answer => (answer === 'more' ? { set: { a: 'novo' }, stepId: 'b' } : null),
          summary: values => Object.entries(values).map(([label, value]) => ({ label, value })),
          summaryTitle: 'Dados',
        },
      ],
      submit: values => submit(values),
      successMessage: 'pronto',
      title: 'Teste',
    });

    it('com `thinkingMs`, a pergunta da IA entra depois da pausa e as opções só aparecem então', () => {
      jasmine.clock().install();
      try {
        service.thinkingMs = 500;
        service.start(flowDefinition());
        service.answer('Ana');

        expect(service.thinking()).toBeTrue();
        expect(service.messages().map(m => m.text)).toEqual(['pergunta a', 'Ana']);
        expect(service.canSkip()).toBeFalse();
        jasmine.clock().tick(500);

        expect(service.thinking()).toBeFalse();
        expect(service.messages().at(-1)?.text).toBe('pergunta b');
        expect(service.canSkip()).toBeTrue();
        expect(service.jump()?.label).toBe('Ir ao fim');
      } finally {
        jasmine.clock().uninstall();
      }
    });

    it('etapa obrigatória conforme as respostas: sem "Pular", sem atalho de salvar e sem salto', () => {
      const def = flowDefinition();

      service.start({
        ...def,
        steps: def.steps.map(step =>
          step.id === 'b' ? { ...step, mandatory: (values): boolean => values['a'] === 'exige' } : step,
        ),
      });
      service.answer('exige');

      expect(service.currentStep()?.id).toBe('b');
      expect(service.canSkip()).toBeFalse();
      expect(service.jump()).toBeNull();
      service.jumpToTarget();
      service.skip();

      expect(service.currentStep()?.id).toBe('b');
      service.answer('');

      // A resposta vazia vai para a validação da etapa (aqui aceita), não é tratada como "Pular".
      expect(service.currentStep()?.id).toBe('fim');
    });

    it('a mesma etapa continua opcional quando a regra de obrigatoriedade não vale', () => {
      const def = flowDefinition();

      service.start({
        ...def,
        steps: def.steps.map(step =>
          step.id === 'b' ? { ...step, mandatory: (values): boolean => values['a'] === 'exige' } : step,
        ),
      });
      service.answer('outro');

      expect(service.canSkip()).toBeTrue();
      expect(service.jump()?.label).toBe('Ir ao fim');
    });

    it('`promptFor` monta a pergunta com as respostas já dadas', () => {
      const def = flowDefinition();

      service.start({
        ...def,
        steps: def.steps.map(step =>
          step.id === 'b' ? { ...step, promptFor: (values): string => `b depois de ${values['a']}` } : step,
        ),
      });
      service.answer('Ana');

      expect(service.messages().at(-1)?.text).toBe('b depois de Ana');
    });

    it('`keep` mantém o que foi respondido e volta a perguntar o que foi pulado; `skipPending` pula as opcionais', () => {
      const def = flowDefinition();

      service.start({
        ...def,
        steps: def.steps.map(step =>
          step.id === 'fim'
            ? { ...step, rewind: (): { keep: true; stepId: string } => ({ keep: true, stepId: 'b' }) }
            : step,
        ),
      });
      service.answer('Ana');
      service.skip();

      expect(service.currentStep()?.id).toBe('fim');
      service.choose({ label: 'Mais', value: 'more' });

      expect(service.currentStep()?.id).toBe('b');
      service.answer('x');

      expect(service.messages().at(-1)?.summary).toContain({ label: 'a', value: 'Ana' });
    });

    it('`skipPending` dá por puladas as opcionais anteriores ao destino', () => {
      const def = flowDefinition();

      service.start({
        ...def,
        steps: [
          { id: 'x', parse: (raw): { value: string } => ({ value: raw }), prompt: 'x' },
          { id: 'y', optional: true, parse: (raw): { value: string } => ({ value: raw }), prompt: 'y' },
          {
            id: 'z',
            parse: (raw): { value: string } => ({ value: raw }),
            prompt: 'z',
            rewind: (): { skipPending: true; stepId: string } => ({ skipPending: true, stepId: 'w' }),
          },
          { id: 'w', parse: (raw): { value: string } => ({ value: raw }), prompt: 'w' },
        ],
      });
      service.answer('1');
      service.skip();
      service.answer('2');

      expect(service.currentStep()?.id).toBe('w');
    });

    it('reiniciar enquanto a IA pensa descarta a fila', () => {
      jasmine.clock().install();
      try {
        service.thinkingMs = 500;
        service.start(flowDefinition());
        service.answer('Ana');
        service.reset();
        jasmine.clock().tick(1000);

        expect(service.thinking()).toBeFalse();
        expect(service.messages()).toEqual([]);
      } finally {
        jasmine.clock().uninstall();
      }
    });

    it('o atalho pula as etapas opcionais que faltam e mostra o resumo na etapa final', () => {
      service.start(flowDefinition());
      service.answer('Ana');
      service.jumpToTarget();

      expect(service.currentStep()?.id).toBe('fim');
      const last = service.messages().at(-1);

      expect(last?.summaryTitle).toBe('Dados');
      expect(last?.summary).toContain({ label: 'a', value: 'Ana' });
      expect(service.jump()).toBeNull();
    });

    it('"Mais" volta à etapa pedida, descartando as respostas dela em diante e gravando as combinadas', () => {
      service.start(flowDefinition());
      service.answer('Ana');
      service.jumpToTarget();
      service.choose({ label: 'Mais', value: 'more' });

      expect(service.currentStep()?.id).toBe('b');
      service.answer('x');

      expect(service.currentStep()?.id).toBe('fim');
      expect(service.messages().at(-1)?.summary).toContain({ label: 'a', value: 'novo' });
    });

    it('atalho sem destino válido ou fora de hora não faz nada', () => {
      service.jumpToTarget();
      service.start({
        ...flowDefinition(),
        steps: [
          {
            id: 'a',
            jumpTo: { label: 'X', stepId: 'inexistente' },
            parse: (raw): { value: string } => ({ value: raw }),
            prompt: 'a',
          },
        ],
      });
      service.jumpToTarget();

      expect(service.currentStep()?.id).toBe('a');
    });
  });
});
