import { inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';

import { RecordFormComponent, RecordFormError } from '../../shared/components/record-form/record-form.component';
import { type RecordField } from '../../shared/components/record-form/record-form.component';
import { REGISTER_PATIENT_ACTION_ID } from '../../shared/services/assistant-action-router';
import { I18nService } from '../../shared/services/i18n.service';
import { type ScreenAction } from '../../shared/services/screen-actions.service';
import { wardName } from '../../shared/utils/ward-name';
import { HospitalContextService } from '../home/hospital-context.service';
import { HypothesisWriter } from '../patient-hub/patient-hub-source';
import { DoctorContactPort } from './doctor-contact.port';
import { type CreateInternacaoRequest, InternacaoCreationPort, InternacaoFieldError } from './internacao-creation.port';
import { PatientCreationPort, PatientFieldError } from './patient-creation.port';
import {
  PATIENT_SEXES,
  type PatientSex,
  type RuleResult,
  validateAdmissionNumber,
  validateBedNumber,
  validateBirthDate,
  validateFullName,
  validateHealthInsurance,
  validateHospitalAdmissionDate,
  validateLocationValue,
  validateMedicalRecordNumber,
  validateNutritionalTherapyStartDate,
} from './patient-registration.rules';
import { type DoctorContact, DoctorFieldError, validateDiagnosis } from './responsible-doctor';

/**
 * "Cadastrar paciente" (Thiago, 2026-12-07): formulário com todos os campos à vista (aberto para texto, seleção para
 * sexo e médico). Nada é obrigatório: um dado só já salva o paciente. Os dados da internação (unidade, ala, leito,
 * convênio, datas) só criam a internação quando algum deles é informado.
 */
@Injectable({ providedIn: 'root' })
export class PatientRegistrationAction {
  private readonly i18n = inject(I18nService);
  private readonly port = inject(PatientCreationPort);
  private readonly internacaoPort = inject(InternacaoCreationPort);
  private readonly hospitals = inject(HospitalContextService);
  private readonly router = inject(Router);
  private readonly doctorPort = inject(DoctorContactPort);
  private readonly hypothesisWriter = inject(HypothesisWriter);
  private readonly doctors = signal<readonly DoctorContact[]>([]);

  build(): ScreenAction {
    void this.loadDoctors();
    const t = (key: string): string => this.i18n.t(`patientRegistration.${key}`);

    return {
      editor: {
        component: RecordFormComponent,
        description: t('formDescription'),
        inputs: {
          fields: (): readonly RecordField[] => this.fields(t),
          formId: 'cadastrar-paciente',
          submit: (values: Readonly<Record<string, string>>): Promise<void> => this.submit(values, t),
          submitLabel: t('savePatient'),
        },
        title: t('formTitle'),
      },
      id: REGISTER_PATIENT_ACTION_ID,
      label: t('formTitle'),
    };
  }

  private fields(t: (key: string) => string): readonly RecordField[] {
    return [
      { id: 'fullName', kind: 'text', label: 'Nome completo', placeholder: 'Ex.: Maria da Silva Santos' },
      {
        check: this.check(t, raw => validateBirthDate(raw, new Date())),
        half: true,
        id: 'birthDate',
        kind: 'text',
        label: 'Data de nascimento',
        placeholder: 'dd/mm/aaaa',
      },
      {
        half: true,
        id: 'sex',
        kind: 'select',
        label: 'Sexo',
        options: PATIENT_SEXES.map(value => ({ label: t(`sex.${value}`), value })),
      },
      { id: 'medicalRecordNumber', kind: 'text', label: 'SAME', placeholder: 'Ex.: 1234567' },
      {
        id: 'doctor',
        kind: 'select',
        label: 'Médico responsável',
        options: this.doctors().map(d => ({
          label: [d.name, d.specialty].filter(Boolean).join(' · '),
          value: String(d.id),
        })),
      },
      {
        id: 'diagnosis',
        kind: 'area',
        label: 'Diagnóstico',
        placeholder: 'Insira os dados relevantes do diagnóstico.',
      },
      { id: 'unit', kind: 'text', label: 'Unidade', placeholder: 'Ex.: UTI Adulto' },
      { id: 'ward', kind: 'text', label: 'Ala', placeholder: 'Ex.: Ala 2' },
      { id: 'bedNumber', kind: 'text', label: 'Leito', placeholder: 'Ex.: 14' },
      { id: 'healthInsurance', kind: 'text', label: 'Convênio', placeholder: 'Ex.: Unimed' },
      { id: 'admissionNumber', kind: 'text', label: 'Número de atendimento', placeholder: 'Ex.: 20260001234' },
      {
        check: this.check(t, raw => validateHospitalAdmissionDate(raw, new Date())),
        id: 'hospitalAdmissionDate',
        kind: 'text',
        label: 'Data de internação',
        placeholder: 'dd/mm/aaaa',
      },
      {
        check: this.check(t, raw => validateNutritionalTherapyStartDate(raw, new Date())),
        id: 'nutritionalTherapyStartDate',
        kind: 'text',
        label: 'Início da terapia nutricional',
        placeholder: 'dd/mm/aaaa',
      },
    ];
  }

  /** A mesma regra do salvamento, para o campo apontar o erro do que veio da IA. */
  private check<T>(
    t: (key: string) => string,
    rule: (text: string) => RuleResult<T>,
  ): (value: string) => string | null {
    return value => {
      const result = rule(value);

      return 'code' in result ? t(`messages.${result.code}`) : null;
    };
  }

  private async loadDoctors(): Promise<void> {
    try {
      this.doctors.set(await this.doctorPort.list());
    } catch {
      // sem a lista só não há médico para escolher; o restante do cadastro segue
    }
  }

  private async submit(values: Readonly<Record<string, string>>, t: (key: string) => string): Promise<void> {
    const hospitalId = this.hospitals.selected()?.id;

    if (hospitalId === undefined) {
      throw new RecordFormError(t('messages.noHospital'));
    }
    const today = new Date();
    const message = (code: string): string => t(`messages.${code}`);
    const check = <T>(raw: string | undefined, rule: (text: string) => RuleResult<T>): T | undefined => {
      if (raw === undefined) {
        return undefined;
      }
      const result = rule(raw);

      if ('code' in result) {
        throw new RecordFormError(message(result.code));
      }

      return result.value;
    };
    const fullName = check(values['fullName'], validateFullName);
    const birthDate = check(values['birthDate'], raw => validateBirthDate(raw, today));
    const same = check(values['medicalRecordNumber'], validateMedicalRecordNumber);
    const diagnosis =
      (values['diagnosis'] as string | undefined) === undefined ? undefined : validateDiagnosis(values['diagnosis']);
    const admission = this.admissionOf(values, today, check);

    if (diagnosis && 'code' in diagnosis) {
      throw new RecordFormError(message(diagnosis.code));
    }
    try {
      const patient = await this.port.create({
        hospitalId,
        ...(fullName ? { fullName } : {}),
        ...(birthDate ? { birthDate } : {}),
        ...(values['sex'] ? { sex: values['sex'] as PatientSex } : {}),
        ...(same ? { medicalRecordNumber: same } : {}),
        ...(values['doctor'] ? { responsibleDoctorId: Number(values['doctor']) } : {}),
      });

      if (diagnosis && 'value' in diagnosis && diagnosis.value !== '') {
        await this.hypothesisWriter.save({
          at: new Date().toISOString(),
          author: '',
          origin: 'manual',
          patientId: String(patient.id),
          text: diagnosis.value,
        });
      }
      if (Object.keys(admission).length > 0) {
        await this.internacaoPort.create(patient.id, admission);
      }
      void this.router.navigate(['/patients', patient.id]);
    } catch (error) {
      if (
        error instanceof PatientFieldError ||
        error instanceof InternacaoFieldError ||
        error instanceof DoctorFieldError
      ) {
        throw new RecordFormError(error.message || message('error'));
      }
      throw error;
    }
  }

  /** Só o que foi informado da internação (nada é obrigatório). */
  private admissionOf(
    values: Readonly<Record<string, string>>,
    today: Date,
    check: <T>(raw: string | undefined, rule: (text: string) => RuleResult<T>) => T | undefined,
  ): CreateInternacaoRequest {
    const bedNumber = check(values['bedNumber'], validateBedNumber);
    const healthInsurance = check(values['healthInsurance'], validateHealthInsurance);
    const admissionNumber = check(values['admissionNumber'], validateAdmissionNumber);
    const hospitalAdmissionDate = check(values['hospitalAdmissionDate'], raw =>
      validateHospitalAdmissionDate(raw, today),
    );
    const nutritionalTherapyStartDate = check(values['nutritionalTherapyStartDate'], raw =>
      validateNutritionalTherapyStartDate(raw, today),
    );
    const unit = check(values['unit'], validateLocationValue);
    const ward = check(values['ward'], validateLocationValue);
    const locations = [
      ...(unit ? [{ locationType: 'UNIDADE' as const, locationValue: unit }] : []),
      ...(ward ? [{ locationType: 'ALA' as const, locationValue: wardName(ward) }] : []),
    ];

    return {
      ...(bedNumber ? { bedNumber } : {}),
      ...(healthInsurance ? { healthInsurance } : {}),
      ...(admissionNumber ? { admissionNumber } : {}),
      ...(hospitalAdmissionDate ? { hospitalAdmissionDate } : {}),
      ...(nutritionalTherapyStartDate ? { nutritionalTherapyStartDate } : {}),
      ...(locations.length > 0 ? { locations } : {}),
    };
  }
}
