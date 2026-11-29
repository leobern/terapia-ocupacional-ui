import { TestBed } from '@angular/core/testing';

import { AiAssistantService } from '../../../shared/services/ai-assistant.service';
import { AssistantConversationService } from '../../../shared/services/assistant-conversation.service';
import { ClinicalAssessmentConversation, parseHeightCm, parseWeight } from './clinical-assessment.conversation';
import { calculateBmi, type ClinicalAssessment } from './clinical-assessment.models';
import { ClinicalAssessmentSource } from './clinical-assessment-source';

describe('ClinicalAssessmentConversation', () => {
  let save: jasmine.Spy<(patientId: string, assessment: ClinicalAssessment) => Promise<void>>;
  let onSaved: jasmine.Spy;
  let flow: AssistantConversationService;
  const texts = (): string[] => flow.messages().map(m => m.text);
  const answers = (...list: string[]): void => list.forEach(a => flow.answer(a));
  const settle = (): Promise<void> => new Promise<void>(resolve => setTimeout(resolve));

  beforeEach(() => {
    spyOnProperty(navigator, 'language').and.returnValue('pt-BR');
    save = jasmine.createSpy('save').and.resolveTo();
    onSaved = jasmine.createSpy('onSaved');
    TestBed.configureTestingModule({
      providers: [{ provide: ClinicalAssessmentSource, useValue: { save } }],
    });
    flow = TestBed.inject(AssistantConversationService);
    TestBed.inject(AiAssistantService).openAction(TestBed.inject(ClinicalAssessmentConversation).build('42', onSaved));
  });

  it('pergunta, nesta ordem, tipo de terapia, dispositivo, peso e altura', () => {
    expect(flow.currentStep()?.id).toBe('tnType');
    expect(flow.options().map(o => o.label)).toEqual(['Enteral (NE)', 'Parenteral (NP)', 'Oral (VO)']);
    answers('NE');

    expect(flow.currentStep()?.id).toBe('device');
    expect(flow.options().map(o => o.label)).toContain('Não tem');
    answers('SNE');

    expect(flow.currentStep()?.id).toBe('weight');
    answers('51,4');

    expect(flow.currentStep()?.id).toBe('height');
    answers('163');

    expect(flow.currentStep()?.id).toBe('extras');
  });

  it('cada resposta inválida repete a pergunta com a mensagem', () => {
    answers('talvez');

    expect(texts().at(-2)).toContain('Escolha o tipo de terapia');
    answers('enteral', 'nenhum');

    expect(texts().at(-2)).toContain('Escolha o dispositivo');
    answers('Não tem', 'abc');

    expect(texts().at(-2)).toContain('Informe o peso');
    answers('0');

    expect(flow.currentStep()?.id).toBe('weight');
    answers('51', '5');

    expect(texts().at(-2)).toContain('Informe a altura');
    expect(flow.currentStep()?.id).toBe('height');
  });

  it('sem outros dados vai ao resumo com o IMC calculado e salva só os 4 obrigatórios', async () => {
    answers('NE', 'SNE', '51,4', '1,63', 'não');
    const summary = flow.messages().at(-1)?.summary ?? [];

    expect(flow.currentStep()?.id).toBe('confirmSave');
    expect(summary).toEqual([
      { label: 'Tipo de terapia', value: 'Enteral (NE)' },
      { label: 'Dispositivo', value: 'Sonda nasoenteral (SNE)' },
      { label: 'Peso', value: '51,4 kg' },
      { label: 'Altura', value: '163 cm' },
      { label: 'IMC (calculado)', value: '19,3 kg/m²' },
    ]);
    answers('talvez');

    expect(texts().at(-2)).toContain('Toque em Salvar');
    answers('salvar');
    await settle();

    expect(save).toHaveBeenCalledOnceWith('42', {
      device: 'SNE',
      heightCm: 163,
      items: [],
      tnType: 'NE',
      weightKg: 51.4,
    });

    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(texts().at(-1)).toBe('Avaliação clínica salva.');
  });

  it('"Não tem" de dispositivo grava dispositivo vazio', async () => {
    answers('VO', 'NONE', '60', '170', 'não', 'salvar');
    await settle();

    expect(save.calls.mostRecent().args[1]).toEqual(jasmine.objectContaining({ device: '', tnType: 'VO' }));
  });

  it('o atalho de um dado padrão traz a unidade e as faixas; o valor e "mais algum?" seguem', async () => {
    answers('NE', 'SNE', '51', '163', 'sim');

    expect(flow.currentStep()?.id).toBe('extraTitle1');
    expect(flow.options().map(o => o.label)).toContain('Handgrip');
    answers('handgrip');

    expect(flow.currentStep()?.id).toBe('extraValue1');
    answers('14');

    expect(flow.currentStep()?.id).toBe('more1');
    answers('sim', 'Glicemia', '183');

    expect(flow.currentStep()?.id).toBe('more2');
    answers('não', 'salvar');
    await settle();
    const items = save.calls.mostRecent().args[1].items;

    expect(items.map(i => [i.title, i.value, i.unit])).toEqual([
      ['Handgrip', '14', 'kgf'],
      ['Glicemia', '183', ''],
    ]);

    expect(items[0].ranges.length).toBeGreaterThan(0);
    expect(items[1].ranges).toEqual([]);
  });

  it('não repete um dado já informado, valida o valor e para no terceiro dado', () => {
    answers('NE', 'SNE', '51', '163', 'sim', 'SARC-F');
    answers('   ');

    expect(texts().at(-2)).toContain('Informe o valor');
    answers('3', 'sim', 'sarc-f');

    expect(texts().at(-2)).toContain('já foi informado');
    answers('Panturrilha', '31', 'sim', 'Intestino', '2');

    expect(flow.currentStep()?.id).toBe('confirmSave');
  });

  it('"mais algum?" só aceita sim ou não', () => {
    answers('NE', 'SNE', '51', '163', 'talvez');

    expect(texts().at(-2)).toBe('Responda sim ou não.');
    expect(flow.currentStep()?.id).toBe('extras');
  });

  it('título longo demais é recusado', () => {
    answers('NE', 'SNE', '51', '163', 'sim', 'a'.repeat(101));

    expect(texts().at(-2)).toContain('Informe o nome do dado');
  });

  it('falha ao salvar mostra o erro e não chama onSaved', async () => {
    save.and.rejectWith(new Error('x'));
    answers('NE', 'SNE', '51', '163', 'não', 'salvar');
    await settle();

    expect(onSaved).not.toHaveBeenCalled();
    expect(texts().at(-1)).toBe('Não foi possível salvar a avaliação clínica. Tente novamente.');
  });
});

describe('parseWeight / parseHeightCm / calculateBmi', () => {
  it('peso aceita vírgula e "kg", e recusa fora de 0–500', () => {
    expect(parseWeight('51,4')).toBe(51.4);
    expect(parseWeight('51.4 kg')).toBe(51.4);
    expect(parseWeight('0')).toBeNull();
    expect(parseWeight('501')).toBeNull();
    expect(parseWeight('abc')).toBeNull();
  });

  it('altura aceita cm ou metros e recusa fora de 30–300 cm', () => {
    expect(parseHeightCm('172')).toBe(172);
    expect(parseHeightCm('172 cm')).toBe(172);
    expect(parseHeightCm('1,72')).toBe(172);
    expect(parseHeightCm('1.72 m')).toBe(172);
    expect(parseHeightCm('20')).toBeNull();
    expect(parseHeightCm('301')).toBeNull();
    expect(parseHeightCm('-1')).toBeNull();
    expect(parseHeightCm('x')).toBeNull();
  });

  it('IMC padrão: peso ÷ altura² com uma casa', () => {
    expect(calculateBmi(51, 163)).toBe(19.2);
    expect(calculateBmi(70, 172)).toBe(23.7);
    expect(calculateBmi(70, 0)).toBeNull();
    expect(calculateBmi(Number.NaN, 170)).toBeNull();
  });
});
