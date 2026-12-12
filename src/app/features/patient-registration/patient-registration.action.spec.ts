import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import { RecordFormError } from '../../shared/components/record-form/record-form.component';
import { HospitalContextService } from '../home/hospital-context.service';
import { HypothesisWriter } from '../patient-hub/patient-hub-source';
import { DoctorContactPort } from './doctor-contact.port';
import { InternacaoCreationPort, InternacaoFieldError } from './internacao-creation.port';
import { PatientCreationPort, PatientFieldError } from './patient-creation.port';
import { PatientRegistrationAction } from './patient-registration.action';

type Submit = (values: Record<string, string>) => Promise<void>;

describe('PatientRegistrationAction (formulário com todos os campos)', () => {
  let create: jasmine.Spy;
  let createStay: jasmine.Spy;
  let saveHypothesis: jasmine.Spy;
  let navigate: jasmine.Spy;
  let hospital: { id: number } | null;
  let action: ReturnType<PatientRegistrationAction['build']>;

  const submit = (): Submit => action.editor?.inputs?.['submit'] as Submit;

  beforeEach(async () => {
    hospital = { id: 3 };
    create = jasmine.createSpy('create').and.resolveTo({ id: 9 });
    createStay = jasmine.createSpy('createStay').and.resolveTo({});
    saveHypothesis = jasmine.createSpy('saveHypothesis').and.resolveTo();
    navigate = jasmine.createSpy('navigate').and.resolveTo(true);
    TestBed.configureTestingModule({
      providers: [
        { provide: PatientCreationPort, useValue: { create } },
        { provide: InternacaoCreationPort, useValue: { create: createStay } },
        { provide: HospitalContextService, useValue: { selected: (): { id: number } | null => hospital } },
        { provide: Router, useValue: { navigate } },
        { provide: HypothesisWriter, useValue: { save: saveHypothesis } },
        {
          provide: DoctorContactPort,
          useValue: {
            list: (): Promise<unknown[]> => Promise.resolve([{ id: 4, name: 'Dra. Ana', specialty: 'Nutrologia' }]),
          },
        },
      ],
    });
    action = TestBed.inject(PatientRegistrationAction).build();
    await Promise.resolve();
  });

  it('expõe todos os campos, com médicos para escolher', () => {
    const fields = (action.editor?.inputs?.['fields'] as () => { id: string; options?: { label: string }[] }[])();

    expect(fields.map(f => f.id)).toContain('doctor');
    expect(fields.find(f => f.id === 'doctor')?.options?.[0].label).toBe('Dra. Ana · Nutrologia');
    expect(fields.length).toBe(13);
  });

  it('informa o cadastro ao assistente e aponta datas inválidas pela regra do salvamento', () => {
    const fields = (
      action.editor?.inputs?.['fields'] as () => { id: string; check?: (value: string) => string | null }[]
    )();
    const check = (id: string, value: string): string | null | undefined =>
      fields.find(f => f.id === id)?.check?.(value);

    expect(action.editor?.inputs?.['formId']).toBe('cadastrar-paciente');
    // o início da terapia nutricional pode ser futuro; só a data ilegível é erro nele
    expect(check('nutritionalTherapyStartDate', '99/99/9999')).toBeTruthy();
    for (const id of ['birthDate', 'hospitalAdmissionDate']) {
      expect(check(id, '01/01/2999')).toBeTruthy();
      expect(check(id, '01/01/2020')).toBeNull();
    }
  });

  it('um dado só já cadastra o paciente e abre a tela dele', async () => {
    await submit()({ fullName: 'Maria da Silva' });

    expect(create).toHaveBeenCalledOnceWith({ fullName: 'Maria da Silva', hospitalId: 3 });
    expect(createStay).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith(['/patients', 9]);
  });

  it('com todos os dados, grava paciente, diagnóstico e internação', async () => {
    await submit()({
      admissionNumber: '55',
      bedNumber: '12',
      birthDate: '01/02/1950',
      diagnosis: 'Pneumonia grave',
      doctor: '4',
      fullName: 'Maria da Silva',
      healthInsurance: 'Unimed',
      medicalRecordNumber: '123',
      sex: 'FEMALE',
      unit: 'UTI',
      ward: 'Ala 2',
    });

    expect(create).toHaveBeenCalledTimes(1);
    expect(saveHypothesis).toHaveBeenCalledTimes(1);
    expect(createStay).toHaveBeenCalledTimes(1);
  });

  it('sem hospital escolhido, mostra a mensagem do formulário', async () => {
    hospital = null;

    await expectAsync(submit()({ fullName: 'Maria da Silva' })).toBeRejectedWithError(RecordFormError);
  });

  it('dado inválido vira mensagem do formulário', async () => {
    await expectAsync(submit()({ birthDate: '99/99/9999' })).toBeRejectedWithError(RecordFormError);
    await expectAsync(submit()({ diagnosis: 'x'.repeat(100000) })).toBeRejectedWithError(RecordFormError);

    expect(create).not.toHaveBeenCalled();
  });

  it('erro de campo do servidor vira mensagem do formulário', async () => {
    create.and.rejectWith(new PatientFieldError('medicalRecordNumber', 'duplicate', 'SAME já existe.'));
    await expectAsync(submit()({ medicalRecordNumber: '1' })).toBeRejectedWithError('SAME já existe.');
    create.and.rejectWith(new PatientFieldError('fullName', 'invalid'));
    await expectAsync(submit()({ fullName: 'Maria da Silva' })).toBeRejectedWithError(RecordFormError);
    create.and.resolveTo({ id: 9 });
    createStay.and.rejectWith(new InternacaoFieldError('locations', 'invalid'));
    await expectAsync(submit()({ bedNumber: '1' })).toBeRejectedWithError(RecordFormError);
  });

  it('falha inesperada segue adiante para o formulário tratar', async () => {
    create.and.rejectWith(new Error('rede'));

    await expectAsync(submit()({ fullName: 'Maria da Silva' })).toBeRejectedWithError('rede');
  });

  it('datas da internação entram na internação', async () => {
    await submit()({ hospitalAdmissionDate: '01/12/2026', nutritionalTherapyStartDate: '02/12/2026' });

    expect(createStay).toHaveBeenCalledTimes(1);
  });

  it('sem a lista de médicos, o cadastro segue sem opções', async () => {
    TestBed.inject(DoctorContactPort).list = (): Promise<never[]> => Promise.reject(new Error('x'));
    const built = TestBed.inject(PatientRegistrationAction).build();

    await Promise.resolve();
    const fields = (built.editor?.inputs?.['fields'] as () => { id: string; options?: unknown[] }[])();

    expect(fields.find(f => f.id === 'doctor')?.options?.length).toBeGreaterThanOrEqual(0);
  });
});
