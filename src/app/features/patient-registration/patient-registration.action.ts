import { inject, Injectable } from '@angular/core';
import { Router } from '@angular/router';

import { REGISTER_PATIENT_ACTION_ID } from '../../shared/services/assistant-action-router';
import { I18nService } from '../../shared/services/i18n.service';
import {
  type ConversationParseResult,
  type ConversationStep,
  ConversationStepError,
  type ScreenAction,
} from '../../shared/services/screen-actions.service';
import { formatBirthDate } from '../../shared/utils/br-date';
import { HospitalContextService } from '../home/hospital-context.service';
import { HypothesisWriter } from '../patient-hub/patient-hub-source';
import { DoctorContactPort } from './doctor-contact.port';
import {
  type CreateInternacaoRequest,
  InternacaoCreationPort,
  InternacaoFieldError,
  type InternacaoLocation,
} from './internacao-creation.port';
import { type CreatedPatient, PatientCreationPort, PatientFieldError } from './patient-creation.port';
import {
  LOCATION_KINDS,
  type LocationKind,
  PATIENT_SEXES,
  type PatientMessageCode,
  type PatientSex,
  type RuleResult,
  validateAdmissionNumber,
  validateAdmitChoice,
  validateBedNumber,
  validateBirthDate,
  validateFullName,
  validateHealthInsurance,
  validateHospitalAdmissionDate,
  validateLocationType,
  validateLocationValue,
  validateMedicalRecordNumber,
  validateNutritionalTherapyStartDate,
  validateSex,
} from './patient-registration.rules';
import {
  decodeDoctorChoice,
  type DoctorContact,
  DoctorFieldError,
  type DoctorRuleResult,
  matchDoctor,
  validateDiagnosis,
  validatePhone,
  validateSpecialty,
} from './responsible-doctor';

const MESSAGE_BY_CODE: Readonly<Record<string, PatientMessageCode>> = {
  'MSG-01': 'MSG-01',
  'MSG-02': 'MSG-02',
  'MSG-03': 'MSG-03',
  'MSG-05': 'MSG-05',
  'MSG-08': 'MSG-08',
  'MSG-09': 'MSG-09',
  'MSG-10': 'MSG-10',
  'MSG-23': 'MSG-23',
};

/** 422 de `locations` volta à pergunta correspondente (tipo = MSG-09, valor = MSG-10). */
const LOCATION_STEP_BY_CODE: Readonly<Record<string, string>> = {
  'MSG-09': 'location1Type',
  'MSG-10': 'location1Value',
};

/** 422 ao criar o contato do médico volta à pergunta correspondente. */
const DOCTOR_STEP_BY_FIELD = { name: 'doctor', phone: 'doctorPhone', specialty: 'doctorSpecialty' } as const;

const ADMISSION_FIELDS = [
  'bedNumber',
  'healthInsurance',
  'admissionNumber',
  'hospitalAdmissionDate',
  'nutritionalTherapyStartDate',
] as const;

/** Tentativa de cadastro em andamento: o que já foi gravado, para não repetir ao tentar de novo após uma falha. */
interface PendingRegistration {
  readonly key: string;
  readonly patient: CreatedPatient;
  readonly doctorId: number;
  diagnosisSaved: boolean;
  admissionSaved: boolean;
}

/**
 * Ação "Cadastrar paciente" (US-002-1-02): o assistente pergunta nome, nascimento, sexo e SAME, um por
 * vez, valida cada resposta e cria o paciente no hospital ativo da sessão (RN-04).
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

  /** Médicos e contatos da plataforma, lidos ao abrir o cadastro (as perguntas seguintes consultam esta lista). */
  private doctors: readonly DoctorContact[] = [];

  /**
   * Paciente já criado cuja internação falhou: ao tentar de novo (ou corrigir a data), reaproveita-o em vez de
   * criar outro. Limpo quando o envio inteiro conclui.
   */
  private pending: PendingRegistration | null = null;

  build(): ScreenAction {
    void this.loadDoctors();
    const t = (key: string): string => this.i18n.t(`patientRegistration.${key}`);
    const message = (code: string): string => t(`messages.${code}`);
    const sexLabels = Object.fromEntries(PATIENT_SEXES.map(sex => [sex, t(`sex.${sex}`)])) as Record<
      PatientSex,
      string
    >;
    const parse = <T extends string>(result: RuleResult<T>): ConversationParseResult =>
      'code' in result ? { error: message(result.code) } : { value: result.value };
    const extrasOptions = [
      { label: t('extras.yes'), value: 'yes' },
      { label: t('extras.no'), value: 'no' },
    ];
    // "Sim, quero informar" / "Não, seguir" (e "sim"/"não" digitados) valem como resposta.
    const parseExtras = (raw: string): ConversationParseResult => {
      // Sem acento nem caixa: "Não, seguir" e "nao" valem igual (o rótulo pode vir em NFC ou NFD).
      const answer = raw.normalize('NFD').replace(/[̀-ͯ]/gu, '').trim().toLowerCase();

      if (answer.startsWith('sim')) {
        return { value: 'yes' };
      }

      return answer.startsWith('nao') ? { value: 'no' } : parse(validateAdmitChoice(raw));
    };
    const wantsExtras = (values: Readonly<Record<string, string>>): boolean =>
      values['extrasBasic'] === 'yes' || values['extrasAdmission'] === 'yes';

    return {
      conversation: {
        errorMessage: message('error'),
        skipLabel: t('skip'),
        steps: [
          { id: 'fullName', parse: raw => parse(validateFullName(raw)), prompt: t('prompts.fullName') },
          {
            id: 'birthDate',
            parse: raw => parse(validateBirthDate(raw, new Date())),
            prompt: t('prompts.birthDate'),
          },
          {
            id: 'sex',
            options: PATIENT_SEXES.map(sex => ({ label: sexLabels[sex], value: sex })),
            parse: raw => parse(validateSex(raw, sexLabels)),
            prompt: t('prompts.sex'),
          },
          {
            // US-002-1-05: internação é opcional; "sim" habilita as perguntas da US-002-1-06 (todas opcionais).
            id: 'admit',
            options: [
              { label: t('admit.yes'), value: 'yes' },
              { label: t('admit.no'), value: 'no' },
            ],
            parse: raw => parse(validateAdmitChoice(raw)),
            prompt: t('prompts.admit'),
          },
          // Diagnóstico de internação e médico responsável (Thiago, 2026-11-29): obrigatórios, antes dos dados opcionais.
          // O diagnóstico é o mesmo do card Diagnóstico da tela do Paciente.
          {
            id: 'diagnosis',
            parse: raw => this.parseDoctorRule(validateDiagnosis(raw), message),
            prompt: t('prompts.diagnosis'),
          },
          ...this.doctorSteps(t, message),
          // Perguntas opcionais não são feitas de cara (Thiago, 2026-11-27): uma pergunta geral lista os tópicos e só
          // quem quer contribuir os responde. "Não" segue direto para salvar.
          {
            id: 'extrasBasic',
            options: extrasOptions,
            parse: parseExtras,
            prompt: t('prompts.extrasBasic'),
            when: values => values['admit'] === 'no',
          },
          {
            id: 'extrasAdmission',
            options: extrasOptions,
            parse: parseExtras,
            prompt: t('prompts.extrasAdmission'),
            when: values => values['admit'] === 'yes',
          },
          {
            id: 'medicalRecordNumber',
            optional: true,
            parse: raw => parse(validateMedicalRecordNumber(raw)),
            prompt: t('prompts.medicalRecordNumber'),
            jumpTo: { label: t('savePatient'), stepId: 'confirmSave' },
            when: wantsExtras,
          },
          ...this.admissionSteps(t, parse),
          {
            // Fim do cadastro: cartão com os dados coletados, "Salvar" (principal) e "Informar mais dados". Também vale
            // digitar "salvar"/"sim" ou "informar mais".
            id: 'confirmSave',
            options: [
              { label: t('save'), primary: true, value: 'save' },
              { label: t('moreData'), value: 'more' },
            ],
            parse: (raw): ConversationParseResult => {
              const answer = raw.trim().toLowerCase();

              if (['salvar', 'sim', 'pode', 'ok', 'pode salvar'].includes(answer)) {
                return { value: 'save' };
              }

              return /^(informar|ajustar|mais)/u.test(answer) ? { value: 'more' } : { error: message('saveChoice') };
            },
            prompt: t('prompts.confirmSave'),
            // "Informar mais dados": reabre as perguntas opcionais (marca "sim" na pergunta geral de extras).
            rewind: (answer, values): { set: Record<string, string>; stepId: string } | null => {
              if (answer !== 'more') {
                return null;
              }
              const extras = values['admit'] === 'yes' ? 'extrasAdmission' : 'extrasBasic';

              return { set: { [extras]: 'yes' }, stepId: 'medicalRecordNumber' };
            },
            summary: values => this.summaryOf(values, t, sexLabels),
            summaryTitle: t('summary.title'),
          },
        ],
        submit: values => this.submit(values, message),
        successMessage: message('MSG-04'),
        title: t('title'),
      },
      id: REGISTER_PATIENT_ACTION_ID,
      label: t('title'),
    };
  }

  /** Linhas do cartão de resumo antes de salvar: só o que foi informado (RN-01), no formato de leitura. */
  private summaryOf(
    values: Readonly<Record<string, string>>,
    t: (key: string) => string,
    sexLabels: Readonly<Record<PatientSex, string>>,
  ): { label: string; value: string }[] {
    const date = (iso: string | undefined): string => (iso ? formatBirthDate(iso) : '');
    const locations = this.locationsOf(values)
      .map(location => [t(`locationKind.${location.locationType}`), location.locationValue].join(': '))
      .join(' · ');
    const rows: [string, string][] = [
      [t('summary.fullName'), values['fullName'] ?? ''],
      [t('summary.birthDate'), date(values['birthDate'])],
      [t('summary.sex'), sexLabels[values['sex'] as PatientSex] ?? ''],
      [t('summary.admit'), values['admit'] === 'yes' ? t('admit.yes') : t('admit.no')],
      [t('summary.diagnosis'), values['diagnosis'] ?? ''],
      [t('summary.doctor'), this.doctorSummary(values)],
      [t('summary.medicalRecordNumber'), values['medicalRecordNumber'] ?? ''],
      [t('summary.bedNumber'), values['bedNumber'] ?? ''],
      [t('summary.healthInsurance'), values['healthInsurance'] ?? ''],
      [t('summary.admissionNumber'), values['admissionNumber'] ?? ''],
      [t('summary.hospitalAdmissionDate'), date(values['hospitalAdmissionDate'])],
      [t('summary.nutritionalTherapyStartDate'), date(values['nutritionalTherapyStartDate'])],
      [t('summary.locations'), locations],
    ];

    return rows.filter(([, value]) => value !== '').map(([label, value]) => ({ label, value }));
  }

  /** US-002-1-06: dados da internação, um por vez; todos opcionais (RN-01) e só perguntados se o usuário quer internar. */
  private admissionSteps(
    t: (key: string) => string,
    parse: <T extends string>(result: RuleResult<T>) => ConversationParseResult,
  ): ConversationStep[] {
    const when = (values: Readonly<Record<string, string>>): boolean =>
      values['admit'] === 'yes' && values['extrasAdmission'] === 'yes';

    const steps: Pick<ConversationStep, 'id' | 'options' | 'parse' | 'prompt'>[] = [
      { id: 'bedNumber', parse: raw => parse(validateBedNumber(raw)), prompt: t('prompts.bedNumber') },
      {
        id: 'healthInsurance',
        parse: raw => parse(validateHealthInsurance(raw)),
        prompt: t('prompts.healthInsurance'),
      },
      {
        id: 'admissionNumber',
        parse: raw => parse(validateAdmissionNumber(raw)),
        prompt: t('prompts.admissionNumber'),
      },
      {
        id: 'hospitalAdmissionDate',
        options: [{ label: t('today'), value: 'today' }],
        parse: raw => parse(validateHospitalAdmissionDate(raw, new Date())),
        prompt: t('prompts.hospitalAdmissionDate'),
      },
      {
        id: 'nutritionalTherapyStartDate',
        options: [{ label: t('today'), value: 'today' }],
        parse: raw => parse(validateNutritionalTherapyStartDate(raw)),
        prompt: t('prompts.nutritionalTherapyStartDate'),
      },
    ];

    const jumpTo = { label: t('savePatient'), stepId: 'confirmSave' };

    return [...steps.map(step => ({ ...step, jumpTo, optional: true, when })), ...this.locationSteps(t, parse, when)];
  }

  /**
   * US-002-1-07: localizações (Unidade e/ou Ala), até 2, uma de cada tipo (RN-03). Cada linha é uma sequência de
   * perguntas (tipo, valor, "mais uma?"); a última pergunta permite desistir de uma linha antes do envio (RN-04).
   */
  private locationSteps(
    t: (key: string) => string,
    parse: <T extends string>(result: RuleResult<T>) => ConversationParseResult,
    admitting: (values: Readonly<Record<string, string>>) => boolean,
  ): ConversationStep[] {
    const message = (code: string): string => t(`messages.${code}`);
    const labels = Object.fromEntries(LOCATION_KINDS.map(kind => [kind, t(`locationKind.${kind}`)])) as Record<
      LocationKind,
      string
    >;
    const typeOptions = LOCATION_KINDS.map(kind => ({ label: labels[kind], value: kind }));
    const yesNo = [
      { label: t('admit.yes'), value: 'yes' },
      { label: t('admit.no'), value: 'no' },
    ];
    const adding = (values: Readonly<Record<string, string>>): boolean =>
      admitting(values) && values['addLocation'] === 'yes';
    const typeStep = (id: string, prompt: string, when: ConversationStep['when']): ConversationStep => ({
      id,
      options: typeOptions,
      parse: (raw, values): ConversationParseResult => {
        const result = validateLocationType(raw, labels);

        // RN-03: sem repetir o tipo já informado.
        return 'value' in result && values['location1Type'] === result.value && id !== 'location1Type'
          ? { error: message('locationTypeRepeated') }
          : parse(result);
      },
      prompt,
      when,
    });
    const valueStep = (id: string, when: ConversationStep['when']): ConversationStep => ({
      id,
      parse: raw => parse(validateLocationValue(raw)),
      prompt: t(`prompts.${id}`),
      when,
    });
    const choice = (raw: string): ConversationParseResult => parse(validateAdmitChoice(raw));

    return [
      {
        id: 'addLocation',
        options: yesNo,
        optional: true,
        parse: raw => choice(raw),
        prompt: t('prompts.addLocation'),
        jumpTo: { label: t('savePatient'), stepId: 'confirmSave' },
        when: admitting,
      },
      typeStep('location1Type', t('prompts.location1Type'), adding),
      valueStep('location1Value', adding),
      {
        id: 'location1More',
        options: yesNo,
        parse: raw => choice(raw),
        prompt: t('prompts.location1More'),
        when: adding,
      },
      typeStep(
        'location2Type',
        t('prompts.location2Type'),
        values => adding(values) && values['location1More'] === 'yes',
      ),
      valueStep('location2Value', values => adding(values) && values['location1More'] === 'yes'),
      {
        // Cenário 3: com 2 localizações, pedir mais uma só devolve o aviso de limite (nada é adicionado).
        id: 'location2More',
        options: yesNo,
        parse: (raw): ConversationParseResult => {
          const result = validateAdmitChoice(raw);

          return 'value' in result && result.value === 'yes' ? { error: message('locationLimit') } : parse(result);
        },
        prompt: t('prompts.location2More'),
        when: values => 'location2Value' in values,
      },
      {
        // RN-04: desistir de uma linha ainda não salva; "Pular" mantém todas.
        id: 'locationRemove',
        options: LOCATION_KINDS.map(kind => ({ label: t(`locationRemove.${kind}`), value: kind })),
        optional: true,
        parse: (raw, values): ConversationParseResult => {
          const answer = raw.trim().toLowerCase();
          const kind = LOCATION_KINDS.find(
            k => answer === t(`locationRemove.${k}`).toLowerCase() || answer === labels[k].toLowerCase(),
          );

          if (!kind) {
            return { error: message('MSG-09') };
          }

          return this.locationsOf(values).some(location => location.locationType === kind)
            ? { value: kind }
            : { error: message('locationNotInformed') };
        },
        prompt: t('prompts.locationRemove'),
        when: values => 'location1Value' in values,
      },
    ];
  }

  /** Localizações informadas (já sem a removida em `locationRemove`, se houver). */
  private locationsOf(values: Readonly<Record<string, string>>): InternacaoLocation[] {
    const lines = [
      { locationType: values['location1Type'], locationValue: values['location1Value'] },
      { locationType: values['location2Type'], locationValue: values['location2Value'] },
    ].filter(line => line.locationType && line.locationValue) as InternacaoLocation[];

    return lines.filter(line => line.locationType !== values['locationRemove']);
  }

  private async loadDoctors(): Promise<void> {
    try {
      this.doctors = await this.doctorPort.list();
    } catch {
      // sem a lista só dá para cadastrar um contato novo; o envio mostra o erro se o servidor estiver fora
    }
  }

  private parseDoctorRule(
    result: DoctorRuleResult<string>,
    message: (code: string) => string,
  ): ConversationParseResult {
    return 'code' in result ? { error: message(result.code) } : { value: result.value };
  }

  /** Texto do médico responsável no resumo: nome e, se já souber, a especialidade. */
  private doctorSummary(values: Readonly<Record<string, string>>): string {
    const choice = decodeDoctorChoice(values['doctor']);

    if (choice?.kind === 'existing') {
      const doctor = this.doctors.find(d => d.id === choice.id);

      return doctor ? [doctor.name, doctor.specialty].filter(Boolean).join(' · ') : '';
    }

    return choice ? [choice.name, values['doctorSpecialty']].filter(Boolean).join(' · ') : '';
  }

  /**
   * Médico responsável (obrigatório): escolher um cadastrado (chips ou digitando) ou informar um nome novo. Nome que
   * não existe pergunta se quer cadastrá-lo como contato; "Sim" pede a especialidade e o telefone (WhatsApp).
   */
  private doctorSteps(t: (key: string) => string, message: (code: string) => string): ConversationStep[] {
    const isNew = (values: Readonly<Record<string, string>>): boolean =>
      decodeDoctorChoice(values['doctor'])?.kind === 'new';
    const creating = (values: Readonly<Record<string, string>>): boolean =>
      isNew(values) && values['doctorCreate'] === 'yes';
    const yesNo = [
      { label: t('admit.yes'), value: 'yes' },
      { label: t('admit.no'), value: 'no' },
    ];
    const doctors = (): readonly DoctorContact[] => this.doctors;

    return [
      {
        id: 'doctor',
        // As sugestões vêm da lista carregada ao abrir o cadastro (um getter, porque ela chega depois do `build`).
        get options(): ConversationStep['options'] {
          return doctors()
            .slice(0, 6)
            .map(d => ({ label: d.name, value: `id:${String(d.id)}` }));
        },
        parse: (raw): ConversationParseResult => {
          const result = matchDoctor(raw, doctors());

          return 'code' in result
            ? { error: message(result.code) }
            : {
                value: result.value.kind === 'existing' ? `id:${String(result.value.id)}` : `new:${result.value.name}`,
              };
        },
        prompt: t('prompts.doctor'),
      },
      {
        id: 'doctorCreate',
        options: yesNo,
        parse: (raw): ConversationParseResult => {
          const result = validateAdmitChoice(raw);

          return 'code' in result ? { error: message(result.code) } : { value: result.value };
        },
        prompt: t('prompts.doctorCreate'),
        // "Não": volta a perguntar o médico (digitou errado ou prefere escolher um cadastrado).
        rewind: (answer): { stepId: string } | null => (answer === 'no' ? { stepId: 'doctor' } : null),
        when: isNew,
      },
      {
        id: 'doctorSpecialty',
        parse: raw => this.parseDoctorRule(validateSpecialty(raw), message),
        prompt: t('prompts.doctorSpecialty'),
        when: creating,
      },
      {
        id: 'doctorPhone',
        parse: raw => this.parseDoctorRule(validatePhone(raw), message),
        prompt: t('prompts.doctorPhone'),
        when: creating,
      },
    ];
  }

  private async submit(values: Readonly<Record<string, string>>, message: (code: string) => string): Promise<void> {
    const hospitalId = this.hospitals.selected()?.id;

    // RN-04: sem hospital ativo na sessão o cadastro não é enviado.
    if (hospitalId === undefined) {
      throw new Error('Sem hospital ativo na sessão');
    }
    const key = JSON.stringify([
      hospitalId,
      values['fullName'],
      values['birthDate'],
      values['sex'],
      values['medicalRecordNumber'],
    ]);

    try {
      const pending = this.pending?.key === key ? this.pending : await this.startPending(key, hospitalId, values);

      this.pending = pending;
      await this.finish(pending, values);
      this.pending = null;
      // Paciente cadastrado: leva à tela do paciente, onde o médico faz a avaliação clínica (peso, altura e demais itens).
      void this.router.navigate(['/patients', pending.patient.id], { queryParams: { avaliar: '1' } });
    } catch (error) {
      throw this.stepErrorOf(error, message) ?? error;
    }
  }

  /** Grava o que ainda falta (diagnóstico e internação); cada parte só roda uma vez por tentativa. */
  private async finish(pending: PendingRegistration, values: Readonly<Record<string, string>>): Promise<void> {
    // O diagnóstico é o mesmo do card Diagnóstico da tela do Paciente: o paciente já abre com ele cadastrado.
    if (!pending.diagnosisSaved) {
      await this.saveDiagnosis(pending.patient.id, values['diagnosis']);
      pending.diagnosisSaved = true;
    }

    if (values['admit'] === 'yes' && !pending.admissionSaved) {
      await this.internacaoPort.create(pending.patient.id, this.admissionRequest(values));
      pending.admissionSaved = true;
    }
  }

  /** Erro do servidor ligado a uma pergunta: a conversa volta para ela. Outro erro devolve `null`. */
  private stepErrorOf(error: unknown, message: (code: string) => string): ConversationStepError | null {
    if (error instanceof DoctorFieldError) {
      return new ConversationStepError(DOCTOR_STEP_BY_FIELD[error.field], error.message || message('error'));
    }

    if (error instanceof PatientFieldError || error instanceof InternacaoFieldError) {
      const code = MESSAGE_BY_CODE[error.code];
      let stepId: string = error.field;

      if (error.field === 'locations') {
        stepId = LOCATION_STEP_BY_CODE[error.code] ?? 'location1Type';
      } else if (error.field === 'responsibleDoctorId') {
        stepId = 'doctor';
      }

      // A mensagem do servidor tem precedência; sem ela, usa o texto local do código.
      return new ConversationStepError(stepId, error.message || (code ? message(code) : message('error')));
    }

    return null;
  }

  /** Resolve o médico (cria o contato novo, se for o caso) e cria o paciente; cada etapa só roda uma vez por tentativa. */
  private async startPending(
    key: string,
    hospitalId: number,
    values: Readonly<Record<string, string>>,
  ): Promise<PendingRegistration> {
    const doctorId = await this.resolveDoctorId(values);
    const patient = await this.createPatient(hospitalId, values, doctorId);

    return { admissionSaved: false, diagnosisSaved: false, doctorId, key, patient };
  }

  private async resolveDoctorId(values: Readonly<Record<string, string>>): Promise<number> {
    const choice = decodeDoctorChoice(values['doctor']);

    if (choice?.kind === 'existing') {
      return choice.id;
    }

    if (choice?.kind === 'new') {
      const created = await this.doctorPort.create({
        name: choice.name,
        phone: values['doctorPhone'],
        specialty: values['doctorSpecialty'],
      });

      this.doctors = [...this.doctors, created];

      return created.id;
    }
    throw new PatientFieldError('responsibleDoctorId', 'MSG-23');
  }

  private saveDiagnosis(patientId: number, text: string): Promise<void> {
    return this.hypothesisWriter.save({
      at: new Date().toISOString(),
      author: '',
      origin: 'manual',
      patientId: String(patientId),
      text,
    });
  }

  private createPatient(
    hospitalId: number,
    values: Readonly<Record<string, string>>,
    responsibleDoctorId: number,
  ): Promise<CreatedPatient> {
    return this.port.create({
      birthDate: values['birthDate'],
      fullName: values['fullName'],
      hospitalId,
      responsibleDoctorId,
      sex: values['sex'] as PatientSex,
      ...(values['medicalRecordNumber'] ? { medicalRecordNumber: values['medicalRecordNumber'] } : {}),
    });
  }

  /** Só os campos respondidos (RN-01): pular ou "não sei" deixa o campo de fora. */
  private admissionRequest(values: Readonly<Record<string, string>>): CreateInternacaoRequest {
    const fields = Object.fromEntries(
      ADMISSION_FIELDS.filter(field => values[field]).map(field => [field, values[field]]),
    );
    const locations = this.locationsOf(values);

    return locations.length > 0 ? { ...fields, locations } : fields;
  }
}
