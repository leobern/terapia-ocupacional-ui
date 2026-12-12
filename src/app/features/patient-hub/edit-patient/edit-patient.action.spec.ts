import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { RecordFormError } from '../../../shared/components/record-form/record-form.component';
import { EditPatientAction } from './edit-patient.action';

type Submit = (values: Record<string, string>) => Promise<void>;

describe('EditPatientAction (formulário da identificação)', () => {
  let http: HttpTestingController;
  let saved: jasmine.Spy;

  function build(id = '7'): { initial: Record<string, string>; submit: Submit; fields: { id: string }[] } {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    saved = jasmine.createSpy('saved');
    const action = TestBed.inject(EditPatientAction).build(
      { birthDate: '1950-02-01', fullName: 'Maria', id, medicalRecordNumber: null, sex: 'FEMALE' },
      saved,
    );
    const inputs = action.editor?.inputs as Record<string, never>;

    return { fields: inputs['fields'], initial: inputs['initial'], submit: inputs['submit'] };
  }

  it('informa o cadastro ao assistente e aponta nascimento inválido', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const action = TestBed.inject(EditPatientAction).build(
      { birthDate: null, fullName: null, id: '7', medicalRecordNumber: null, sex: null },
      () => undefined,
    );
    const fields = action.editor?.inputs?.['fields'] as { id: string; check?: (value: string) => string | null }[];
    const birth = fields.find(f => f.id === 'birthDate');

    expect(action.editor?.inputs?.['formId']).toBe('alterar-paciente');
    expect(birth?.check?.('31/02/2000')).toBeTruthy();
    expect(birth?.check?.('01/02/2000')).toBeNull();
  });

  it('abre com os campos já preenchidos (sem os vazios)', () => {
    const { fields, initial } = build();

    expect(fields.map(f => f.id)).toEqual(['fullName', 'birthDate', 'sex', 'medicalRecordNumber']);
    expect(initial).toEqual({ birthDate: '01/02/1950', fullName: 'Maria', sex: 'FEMALE' });
  });

  it('grava só o informado e recarrega', async () => {
    const { submit } = build();
    const done = submit({ birthDate: '02/03/1951', fullName: 'Ana' });

    http.expectOne(r => r.method === 'PUT' && r.url.endsWith('/v1/pacientes/7')).flush({});
    await done;

    expect(saved).toHaveBeenCalledTimes(1);
  });

  it('data inválida vira mensagem do formulário', async () => {
    const { submit } = build();

    await expectAsync(submit({ birthDate: 'abc' })).toBeRejectedWithError(RecordFormError);
  });

  it('paciente de exemplo não chama a API', async () => {
    const { submit } = build('p1');

    await submit({ fullName: 'Ana' });

    http.expectNone(() => true);

    expect(saved).toHaveBeenCalledTimes(1);
  });

  it('422 e 409 viram mensagem; outra falha segue adiante', async () => {
    const { submit } = build();
    const first = submit({ fullName: 'Ana' });

    http.expectOne(() => true).flush({ message: 'Nome inválido.' }, { status: 422, statusText: 'x' });
    await expectAsync(first).toBeRejectedWithError('Nome inválido.');
    const second = submit({ fullName: 'Ana' });

    http.expectOne(() => true).flush(null, { status: 409, statusText: 'x' });
    await expectAsync(second).toBeRejectedWithError(RecordFormError);
    const third = submit({ fullName: 'Ana' });

    http.expectOne(() => true).flush(null, { status: 500, statusText: 'x' });
    await expectAsync(third).toBeRejected();
  });

  it('422 sem mensagem usa a padrão e paciente sem dados abre vazio', async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const action = TestBed.inject(EditPatientAction).build(
      { birthDate: null, fullName: null, id: '7', medicalRecordNumber: null, sex: null },
      () => undefined,
    );
    const inputs = action.editor?.inputs as Record<string, never>;
    const submit = inputs['submit'] as Submit;
    const done = submit({ fullName: 'Ana' });

    TestBed.inject(HttpTestingController)
      .expectOne(() => true)
      .flush(null, { status: 422, statusText: 'x' });

    expect(inputs['initial']).toEqual({});
    await expectAsync(done).toBeRejectedWithError(RecordFormError);
  });
});
