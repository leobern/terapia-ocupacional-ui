import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '@environments/environment';
import { firstValueFrom } from 'rxjs';

import {
  type RecordField,
  RecordFormComponent,
  RecordFormError,
} from '../../../shared/components/record-form/record-form.component';
import { I18nService } from '../../../shared/services/i18n.service';
import { type ScreenAction } from '../../../shared/services/screen-actions.service';
import { formatBirthDate } from '../../../shared/utils/br-date';
import { parseBirthDate } from '../../patient-registration/parse-birth-date';

/** Identificação do paciente como está cadastrada; vazio = ainda não informado. */
export interface EditablePatient {
  readonly id: string;
  readonly fullName: string | null;
  readonly birthDate: string | null;
  readonly sex: string | null;
  readonly medicalRecordNumber: string | null;
}

const SEXES = ['FEMALE', 'MALE', 'NOT_INFORMED'] as const;

type Translate = (key: string) => string;

/**
 * Lápis do card do paciente (Thiago, 2026-12-07): formulário com os campos da identificação, já preenchidos com o que
 * existe. Nenhum é obrigatório. Grava com `PUT /api/v1/pacientes/{id}` (atualização parcial). A localização (unidade,
 * ala, leito) tem o próprio "+" na legenda acima do card.
 */
@Injectable({ providedIn: 'root' })
export class EditPatientAction {
  private readonly http = inject(HttpClient);
  private readonly i18n = inject(I18nService);

  build(patient: EditablePatient, onSaved: () => void): ScreenAction {
    const t = this.t();
    const fields: readonly RecordField[] = [
      { id: 'fullName', kind: 'text', label: t('fields.name'), placeholder: 'Ex.: Maria da Silva Santos' },
      {
        check: value => (parseBirthDate(value) === null ? t('messages.invalidBirthDate') : null),
        half: true,
        id: 'birthDate',
        kind: 'text',
        label: t('fields.birthDate'),
        placeholder: 'dd/mm/aaaa',
      },
      {
        half: true,
        id: 'sex',
        kind: 'select',
        label: t('fields.sex'),
        options: SEXES.map(value => ({ label: t(`sex.${value}`), value })),
      },
      { id: 'medicalRecordNumber', kind: 'text', label: t('fields.same'), placeholder: 'Ex.: 1234567' },
    ];
    const initial = Object.fromEntries(
      Object.entries({
        birthDate: patient.birthDate ? formatBirthDate(patient.birthDate) : '',
        fullName: patient.fullName ?? '',
        medicalRecordNumber: patient.medicalRecordNumber ?? '',
        sex: patient.sex ?? '',
      }).filter(([, value]) => value !== ''),
    );

    return {
      editor: {
        component: RecordFormComponent,
        description: t('description'),
        inputs: {
          fields,
          formId: 'alterar-paciente',
          initial,
          submit: (values: Readonly<Record<string, string>>): Promise<void> =>
            this.submit(patient.id, values, onSaved, t),
          submitLabel: t('save'),
        },
        title: t('title'),
      },
      id: 'edit-patient',
      label: t('title'),
    };
  }

  private async submit(
    id: string,
    values: Readonly<Record<string, string>>,
    onSaved: () => void,
    t: Translate,
  ): Promise<void> {
    const birth =
      (values['birthDate'] as string | undefined) === undefined ? undefined : parseBirthDate(values['birthDate']);

    if (birth === null) {
      throw new RecordFormError(t('messages.invalidBirthDate'));
    }
    const body = { ...values, ...(birth ? { birthDate: birth } : {}) };

    // Paciente de exemplo (id não numérico) não tem API: nada a gravar.
    if (/^[1-9]\d*$/u.test(id)) {
      try {
        await firstValueFrom(this.http.put(`${environment.apiBaseUrl}/v1/pacientes/${id}`, body));
      } catch (error) {
        throw this.formErrorOf(error, t) ?? error;
      }
    }
    onSaved();
  }

  /** 422 e 409 do servidor viram a mensagem do sistema; o resto é falha genérica do formulário. */
  private formErrorOf(error: unknown, t: Translate): RecordFormError | null {
    if (error instanceof HttpErrorResponse && (error.status === 422 || error.status === 409)) {
      const body = error.error as { message?: string } | null;

      return new RecordFormError(
        body?.message ?? t(error.status === 409 ? 'messages.duplicateSame' : 'messages.error'),
      );
    }

    return null;
  }

  private t(): Translate {
    return key => this.i18n.t(`patientEdit.${key}`);
  }
}
