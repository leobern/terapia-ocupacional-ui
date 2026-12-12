import { TestBed } from '@angular/core/testing';

import { RecordFormError } from '../../../shared/components/record-form/record-form.component';
import { InternacaoCreationPort } from '../../patient-registration/internacao-creation.port';
import { AddStayAction } from './add-stay.action';

describe('AddStayAction ("+" da localização do paciente)', () => {
  let create: jasmine.Spy;
  let saved: jasmine.Spy;

  type Submit = (values: Record<string, string>) => Promise<void>;

  function submitOf(patientId: string): Submit {
    create = jasmine.createSpy('create').and.resolveTo({});
    saved = jasmine.createSpy('saved');
    TestBed.configureTestingModule({ providers: [{ provide: InternacaoCreationPort, useValue: { create } }] });
    const action = TestBed.inject(AddStayAction).build(patientId, saved);

    return action.editor?.inputs?.['submit'] as Submit;
  }

  it('abre o formulário com unidade, ala e leito', () => {
    TestBed.configureTestingModule({ providers: [{ provide: InternacaoCreationPort, useValue: {} }] });
    const action = TestBed.inject(AddStayAction).build('7', () => undefined);
    const fields = action.editor?.inputs?.['fields'] as { id: string }[];

    expect(fields.map(f => f.id)).toEqual(['unit', 'ward', 'bedNumber']);
    expect(action.editor?.inputs?.['formId']).toBe('nova-internacao');
  });

  it('cria a internação com o que foi informado', async () => {
    const submit = submitOf('7');

    await submit({ bedNumber: '14', ward: 'Ala 2' });

    expect(create).toHaveBeenCalledOnceWith(7, {
      bedNumber: '14',
      locations: [{ locationType: 'ALA', locationValue: 'Ala 2' }],
    });

    expect(saved).toHaveBeenCalledTimes(1);
  });

  it('grava a ala com a palavra mesmo quando só o número é digitado', async () => {
    const submit = submitOf('7');

    await submit({ bedNumber: '14', ward: '7' });

    expect(create).toHaveBeenCalledOnceWith(7, {
      bedNumber: '14',
      locations: [{ locationType: 'ALA', locationValue: 'Ala 7' }],
    });

    expect(saved).toHaveBeenCalledTimes(1);
  });

  it('só a unidade basta', async () => {
    const submit = submitOf('7');

    await submit({ unit: 'UTI' });

    expect(create).toHaveBeenCalledOnceWith(7, { locations: [{ locationType: 'UNIDADE', locationValue: 'UTI' }] });
  });

  it('sem nenhum dado lança erro do formulário', async () => {
    const submit = submitOf('7');

    await expectAsync(submit({})).toBeRejectedWithError(RecordFormError);
  });

  it('paciente de exemplo (id não numérico) não chama a API', async () => {
    const submit = submitOf('p1');

    await submit({ unit: 'UTI' });

    expect(create).not.toHaveBeenCalled();
    expect(saved).toHaveBeenCalledTimes(1);
  });

  it('só o leito não envia localizações', async () => {
    const submit = submitOf('7');

    await submit({ bedNumber: '3' });

    expect(create).toHaveBeenCalledOnceWith(7, { bedNumber: '3' });
  });
});
