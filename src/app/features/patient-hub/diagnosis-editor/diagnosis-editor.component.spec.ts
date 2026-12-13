import { ComponentFixture, TestBed } from '@angular/core/testing';

import { AiAssistantService } from '../../../shared/services/ai-assistant.service';
import { AssistantEditorController } from '../../../shared/services/assistant-editor-controller.service';
import { ConnectivityService } from '../../../shared/services/connectivity.service';
import { NOW, ProfessionalProfileReader } from '../../home/professional-profile';
import { DoctorContactPort } from '../../patient-registration/doctor-contact.port';
import { type DoctorContact, DoctorFieldError } from '../../patient-registration/responsible-doctor';
import { HypothesisSaveRequest } from '../patient-hub.models';
import { HypothesisSynthesizer, HypothesisWriter } from '../patient-hub-source';
import {
  DIAGNOSIS_EMPTY_HINT,
  DIAGNOSIS_MAX_LENGTH,
  DIAGNOSIS_OFFLINE_HINT,
  DIAGNOSIS_SAVE_FAILED_HINT,
  DIAGNOSIS_SYNTH_FAILED_HINT,
  DIAGNOSIS_TOO_LONG_HINT,
  DiagnosisEditorComponent,
  DOCTOR_FIELDS_HINT,
  DOCTOR_LIST_FAILED_HINT,
  DOCTOR_SAVE_FAILED_HINT,
} from './diagnosis-editor.component';

class FakeSynth extends HypothesisSynthesizer {
  result: Promise<string> = Promise.resolve('Texto da IA');
  readonly calls: string[] = [];

  synthesize(text: string): Promise<string> {
    this.calls.push(text);

    return this.result;
  }
}

class FakeWriter extends HypothesisWriter {
  fail = false;
  readonly saved: HypothesisSaveRequest[] = [];

  save(request: HypothesisSaveRequest): Promise<void> {
    if (this.fail) {
      return Promise.reject(new Error('x'));
    }
    this.saved.push(request);

    return Promise.resolve();
  }
}

const ANA: DoctorContact = {
  id: 1,
  name: 'Dra. Ana Souza',
  onPlatform: true,
  phone: '11999998888',
  specialty: 'Cardiologia',
};
const BETO: DoctorContact = { id: 2, name: 'Beto Lima', onPlatform: false, phone: null, specialty: null };

class FakeDoctors extends DoctorContactPort {
  doctors: readonly DoctorContact[] = [ANA, BETO];
  failList = false;
  failAssign = false;
  createResult: Promise<DoctorContact> = Promise.resolve({
    ...BETO,
    id: 3,
    name: 'Carla Dias',
    specialty: 'Nefrologia',
  });
  readonly assigned: [string, number][] = [];
  readonly created: unknown[] = [];

  list(): Promise<readonly DoctorContact[]> {
    return this.failList ? Promise.reject(new Error('x')) : Promise.resolve(this.doctors);
  }

  create(request: unknown): Promise<DoctorContact> {
    this.created.push(request);

    return this.createResult;
  }

  assign(patientId: string, doctor: DoctorContact): Promise<DoctorContact> {
    this.assigned.push([patientId, doctor.id]);

    return this.failAssign ? Promise.reject(new Error('x')) : Promise.resolve(doctor);
  }
}

describe('DiagnosisEditorComponent', () => {
  let fixture: ComponentFixture<DiagnosisEditorComponent>;
  let synth: FakeSynth;
  let writer: FakeWriter;
  let doctors: FakeDoctors;
  let doctorChanged: jasmine.Spy;
  let saved: jasmine.Spy;
  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const text = (): string => root().textContent.replace(/\s+/gu, ' ');
  const area = (): HTMLTextAreaElement => root().querySelector('#dx-text') as HTMLTextAreaElement;
  const controller = (): AssistantEditorController => TestBed.inject(AssistantEditorController);
  const actionIds = (): string[] =>
    controller()
      .active()
      ?.actions()
      .map(a => a.id) ?? [];
  const settle = async (): Promise<void> => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const type = async (value: string): Promise<void> => {
    area().value = value;
    area().dispatchEvent(new Event('input'));
    await settle();
  };
  const run = async (id: string): Promise<void> => {
    controller().run(id);
    await settle();
  };
  const create = async (initial = ''): Promise<void> => {
    fixture = TestBed.createComponent(DiagnosisEditorComponent);
    fixture.componentRef.setInput('patientId', 'p1');
    fixture.componentRef.setInput('initialText', initial);
    fixture.componentRef.setInput('responsibleName', 'Dr. Wanderson Romualdo');
    fixture.componentRef.setInput('responsibleRole', 'Médico assistente');
    fixture.componentRef.setInput('saved', saved);
    fixture.componentRef.setInput('doctorChanged', doctorChanged);
    await settle();
  };

  beforeEach(async () => {
    synth = new FakeSynth();
    writer = new FakeWriter();
    saved = jasmine.createSpy('saved');
    doctorChanged = jasmine.createSpy('doctorChanged');
    doctors = new FakeDoctors();
    TestBed.configureTestingModule({
      providers: [
        { provide: HypothesisSynthesizer, useValue: synth },
        { provide: HypothesisWriter, useValue: writer },
        { provide: DoctorContactPort, useValue: doctors },
        { provide: NOW, useValue: (): Date => new Date(2026, 4, 28, 12, 0) },
        {
          provide: ProfessionalProfileReader,
          useValue: { read: (): { name: string; role: string } => ({ name: 'Michelle', role: 'doctor' }) },
        },
      ],
    });
    TestBed.inject(ConnectivityService).online.set(true);
    await create();
  });

  it('mostra o texto do prontuário (até 1K) e, abaixo, o médico responsável', () => {
    expect(text()).toContain('Prontuário');
    expect(text()).toContain('0/1000');
    expect(area().maxLength).toBe(DIAGNOSIS_MAX_LENGTH);
    expect(text()).toContain('Médico responsável');
    expect(text()).toContain('Dr. Wanderson Romualdo');
    expect(text()).toContain('Médico assistente');
  });

  it('sem texto não há atalhos; com texto aparecem "Sintetizar texto com IA" e "Salvar"', async () => {
    expect(actionIds()).toEqual([]);

    await type('Paciente com IRA.');

    expect(actionIds()).toEqual(['save', 'synthesize']);
    // "Salvar" é o principal (sólido) e vem antes da ação secundária.
    expect(controller().active()?.actions()[0]).toEqual({ finish: true, id: 'save', label: 'Salvar diagnóstico' });
    expect(controller().active()?.actions()[1].label).toBe('Sintetizar texto com IA');
    expect(text()).toContain('17/1000');

    await type('   ');

    expect(actionIds()).toEqual([]);
  });

  it('o ditado do rodapé vai literal para o prontuário, depois do que já havia', async () => {
    await type('AVC.');

    expect(controller().message('disfagia leve')).toBeTrue();
    await settle();

    expect(area().value).toBe('AVC. disfagia leve');
    expect(synth.calls).toEqual([]);
    expect(writer.saved).toEqual([]);
  });

  it('ditado que passa do limite fica no campo de mensagem, com aviso', async () => {
    await type('a'.repeat(DIAGNOSIS_MAX_LENGTH));

    expect(controller().message('mais')).toBeFalse();
    await settle();

    expect(area().value.length).toBe(DIAGNOSIS_MAX_LENGTH);
    expect(text()).toContain(DIAGNOSIS_TOO_LONG_HINT);
  });

  it('abre já com o texto atual na edição', async () => {
    await create('Diagnóstico atual.');

    expect(area().value).toBe('Diagnóstico atual.');
    expect(actionIds()).toEqual(['synthesize']);
    await type('Diagnóstico atual, revisado.');

    expect(actionIds()).toEqual(['save', 'synthesize']);
  });

  it('sintetizar envia o texto, troca pelo resultado e só grava no Salvar (origem ai)', async () => {
    await type('prontuário longo');
    await run('synthesize');

    expect(synth.calls).toEqual(['prontuário longo']);
    expect(area().value).toBe('Texto da IA');
    expect(writer.saved).toEqual([]);

    await run('save');

    expect(writer.saved).toEqual([
      jasmine.objectContaining({ author: 'Michelle', origin: 'ai', patientId: 'p1', text: 'Texto da IA' }),
    ]);

    expect(writer.saved[0].at).toMatch(/^\d{4}-/);
    expect(saved).toHaveBeenCalledOnceWith('Texto da IA');
  });

  it('texto da IA editado antes de salvar grava a origem ai-edited', async () => {
    await type('x');
    await run('synthesize');
    await type('  Texto editado  ');
    await run('save');

    expect(writer.saved[0]).toEqual(jasmine.objectContaining({ origin: 'ai-edited', text: 'Texto editado' }));
  });

  it('salvar sem usar a IA grava a origem manual e fecha o painel', async () => {
    const assistant = TestBed.inject(AiAssistantService);

    spyOn(assistant, 'closePanel');
    await type('Digitado à mão');
    await run('save');

    expect(writer.saved[0]).toEqual(jasmine.objectContaining({ origin: 'manual', text: 'Digitado à mão' }));
    expect(assistant.closePanel).toHaveBeenCalledWith();
  });

  it('salva mesmo quando a tela não pede para ser avisada', async () => {
    fixture = TestBed.createComponent(DiagnosisEditorComponent);
    fixture.componentRef.setInput('patientId', 'p1');
    fixture.componentRef.setInput('initialText', '');
    fixture.componentRef.setInput('responsibleName', 'Dr. Wanderson Romualdo');
    fixture.componentRef.setInput('responsibleRole', 'Médico assistente');
    await settle();
    await type('Sem quem avisar');
    await run('save');

    expect(writer.saved[0]).toEqual(jasmine.objectContaining({ text: 'Sem quem avisar' }));
  });

  it('na falha da IA avisa em texto e mantém o texto para salvar à mão', async () => {
    synth.result = Promise.reject(new Error('fora do ar'));
    await type('colado');
    await run('synthesize');

    expect(text()).toContain(DIAGNOSIS_SYNTH_FAILED_HINT);
    expect(area().value).toBe('colado');

    await run('save');

    expect(writer.saved[0]).toEqual(jasmine.objectContaining({ origin: 'manual', text: 'colado' }));
  });

  it('falha ao gravar avisa e mantém o texto, sem avisar a tela', async () => {
    writer.fail = true;
    await type('x');
    await run('save');

    expect(text()).toContain(DIAGNOSIS_SAVE_FAILED_HINT);
    expect(area().value).toBe('x');
    expect(saved).not.toHaveBeenCalled();
  });

  it('texto vazio não sintetiza nem salva e orienta a escrever', async () => {
    const instance = fixture.componentInstance as unknown as { save(): Promise<void>; synthesize(): Promise<void> };

    await instance.synthesize();
    await settle();

    expect(text()).toContain(DIAGNOSIS_EMPTY_HINT);

    await instance.save();

    expect(synth.calls).toEqual([]);
    expect(writer.saved).toEqual([]);
  });

  it('offline: síntese e gravação indisponíveis com a mensagem de conexão necessária', async () => {
    await type('x');
    TestBed.inject(ConnectivityService).online.set(false);
    await run('synthesize');

    expect(text()).toContain(DIAGNOSIS_OFFLINE_HINT);

    await run('save');

    expect(writer.saved).toEqual([]);
    expect(synth.calls).toEqual([]);
    TestBed.inject(ConnectivityService).online.set(true);
  });

  it('enquanto processa, ignora um segundo pedido', async () => {
    const resolvers: ((v: string) => void)[] = [];

    synth.result = new Promise<string>(r => resolvers.push(r));
    await type('x');
    controller().run('synthesize');
    controller().run('synthesize');
    controller().run('save');
    await settle();

    expect(synth.calls.length).toBe(1);
    expect(text()).toContain('Processando');
    expect(writer.saved).toEqual([]);

    resolvers[0]('pronto');
    await settle();

    expect(area().value).toBe('pronto');
  });

  it('o editor se remove do rodapé ao ser destruído', () => {
    fixture.destroy();

    expect(controller().active()).toBeNull();
  });

  describe('médico responsável', () => {
    const fill = async (id: string, value: string): Promise<void> => {
      const input = root().querySelector<HTMLInputElement>('#' + id) as HTMLInputElement;

      input.value = value;
      input.dispatchEvent(new Event('input'));
      await settle();
    };
    // Com médico já escolhido só há a seleção e o editar: tocar em editar traz a busca de volta.
    const open = async (): Promise<void> => {
      await settle();
      root().querySelector<HTMLButtonElement>('button[aria-label="Editar médico responsável"]')?.click();
      await settle();
    };
    const typeQuery = async (value: string): Promise<void> => {
      const search = root().querySelector<HTMLInputElement>('app-search-field input') as HTMLInputElement;

      search.value = value;
      search.dispatchEvent(new Event('input'));
      await settle();
    };
    const pickSpecialty = async (typed: string, option: string): Promise<void> => {
      await fill('dx-doctor-specialty', typed);
      const choice = Array.from(root().querySelectorAll<HTMLButtonElement>('.combo__option')).find(
        b => b.textContent.trim() === option,
      );

      choice?.click();
      await settle();
    };
    const labelled = (label: string): HTMLButtonElement | undefined =>
      Array.from(root().querySelectorAll<HTMLButtonElement>('button')).find(b => b.textContent.includes(label));

    it('com médico escolhido só aparecem a seleção e o editar; sem busca nem lista', async () => {
      await settle();

      expect(root().querySelector('app-search-field')).toBeNull();
      expect(root().querySelector('.dx__option')).toBeNull();
      expect(root().querySelector('button[aria-label="Editar médico responsável"]')).not.toBeNull();
    });

    it('a busca já vem aberta, com os médicos como sugestão (no máximo 3) e sem botão de cadastro', async () => {
      await open();

      expect(text()).toContain('Beto Lima');
      expect(text()).toContain('Cardiologia');
      expect(root().querySelectorAll('.dx__option').length).toBeLessThanOrEqual(3);
      expect(root().querySelector('.dx__picker app-button')).toBeNull();
    });

    it('a busca filtra a lista ignorando "Dr./Dra." e mostra o vazio', async () => {
      await open();
      const search = root().querySelector<HTMLInputElement>('app-search-field input') as HTMLInputElement;

      search.value = 'dra ana';
      search.dispatchEvent(new Event('input'));
      await settle();

      expect(root().querySelectorAll('.dx__option').length).toBe(1);
      search.value = 'zzz';
      search.dispatchEvent(new Event('input'));
      await settle();

      // Sem resultado não há legenda: só o botão "Cadastrar novo médico" ao lado da busca.
      expect(text()).not.toContain('Nenhum médico encontrado.');
      expect(root().querySelectorAll('.dx__option').length).toBe(0);
      expect(root().querySelector('.dx__picker app-button')).not.toBeNull();
    });

    it('escolher um médico troca no servidor, atualiza o card e avisa a tela', async () => {
      await open();
      (root().querySelectorAll('.dx__option')[1] as HTMLButtonElement).click();
      await settle();

      expect(doctors.assigned).toEqual([['p1', 2]]);
      expect(root().querySelector('.dx__name')?.textContent).toBe('Beto Lima');
      expect(root().querySelector('.dx__role')?.textContent).toBe('Médico responsável');
      expect(doctorChanged).toHaveBeenCalledOnceWith(BETO);
    });

    it('falha ao trocar avisa e mantém o médico atual', async () => {
      doctors.failAssign = true;
      await open();
      (root().querySelectorAll('.dx__option')[0] as HTMLButtonElement).click();
      await settle();

      expect(text()).toContain(DOCTOR_SAVE_FAILED_HINT);
      expect(text()).toContain('Dr. Wanderson Romualdo');
      expect(doctorChanged).not.toHaveBeenCalled();
    });

    it('falha ao carregar a lista avisa', async () => {
      doctors.failList = true;
      fixture.destroy();
      fixture = TestBed.createComponent(DiagnosisEditorComponent);
      fixture.componentRef.setInput('patientId', 'p1');
      await settle();

      expect(text()).toContain(DOCTOR_LIST_FAILED_HINT);
    });

    it('cadastra um médico novo (nome e sobrenome, especialidade e WhatsApp) e já o escolhe', async () => {
      await open();
      await typeQuery('Carla Dias');
      await labelled('Cadastrar novo médico')?.click();
      await settle();
      await fill('dx-doctor-name', 'Carla Dias');
      await pickSpecialty('nefro', 'Nefrologia');
      await fill('dx-doctor-phone', '(11) 98888-7777');
      await labelled('Cadastrar e escolher')?.click();
      await settle();

      expect(doctors.created).toEqual([{ name: 'Carla Dias', phone: '11988887777', specialty: 'Nefrologia' }]);
      expect(doctors.assigned).toEqual([['p1', 3]]);
      expect(root().querySelector('.dx__name')?.textContent).toBe('Carla Dias');
      expect(root().querySelector('.dx__role')?.textContent).toBe('Nefrologia');
    });

    it('"Cadastrar novo médico" já traz o nome digitado na busca', async () => {
      await open();
      const search = root().querySelector<HTMLInputElement>('app-search-field input') as HTMLInputElement;

      search.value = 'Carla Dias';
      search.dispatchEvent(new Event('input'));
      await settle();
      await labelled('Cadastrar novo médico')?.click();
      await settle();

      expect((root().querySelector('#dx-doctor-name') as HTMLInputElement).value).toBe('Carla Dias');
      // O botão some enquanto o cadastro está aberto.
      expect(labelled('Cadastrar novo médico')).toBeUndefined();
    });

    it('a especialidade só vale escolhida da lista (digitar de novo limpa); sem ela o cadastro avisa', async () => {
      await open();
      await typeQuery('Carla Dias');
      await labelled('Cadastrar novo médico')?.click();
      await settle();
      await fill('dx-doctor-name', 'Carla Dias');
      await fill('dx-doctor-phone', '11988887777');
      await fill('dx-doctor-specialty', 'nefro');
      await labelled('Cadastrar e escolher')?.click();
      await settle();

      expect(text()).toContain(DOCTOR_FIELDS_HINT);
      expect(doctors.created).toEqual([]);
    });

    it('cadastro com campo faltando avisa e não chama o servidor; Cancelar volta à lista', async () => {
      await open();
      await typeQuery('Carla Dias');
      await labelled('Cadastrar novo médico')?.click();
      await settle();
      await fill('dx-doctor-name', 'Carla');
      await labelled('Cadastrar e escolher')?.click();
      await settle();

      expect(text()).toContain(DOCTOR_FIELDS_HINT);
      expect(doctors.created).toEqual([]);
      await labelled('Cancelar')?.click();
      await settle();

      expect(text()).toContain('Cadastrar novo médico');
    });

    it('422 do servidor mostra o texto dele; outra falha, o aviso genérico', async () => {
      doctors.createResult = Promise.reject(new DoctorFieldError('phone', 'MSG-22', 'Telefone recusado.'));
      await open();
      await typeQuery('Carla Dias');
      await labelled('Cadastrar novo médico')?.click();
      await settle();
      await fill('dx-doctor-name', 'Carla Dias');
      await pickSpecialty('nefro', 'Nefrologia');
      await fill('dx-doctor-phone', '11988887777');
      await labelled('Cadastrar e escolher')?.click();
      await settle();

      expect(text()).toContain('Telefone recusado.');
      doctors.createResult = Promise.reject(new Error('x'));
      await labelled('Cadastrar e escolher')?.click();
      await settle();

      expect(text()).toContain(DOCTOR_SAVE_FAILED_HINT);
    });

    it('paciente sem médico não mostra a linha do médico atual, nem avatar "--"', async () => {
      fixture.destroy();
      fixture = TestBed.createComponent(DiagnosisEditorComponent);
      fixture.componentRef.setInput('patientId', 'p1');
      await settle();

      expect(root().querySelector('[data-testid="diagnosis-current-doctor"]')).toBeNull();
      expect(root().querySelector('app-avatar')).toBeNull();
    });
  });
});
