import { ChangeDetectionStrategy, Component, computed, effect, inject, input, OnInit, signal } from '@angular/core';

import { AvatarComponent } from '../../../shared/components/avatar/avatar.component';
import { ButtonComponent } from '../../../shared/components/button/button.component';
import { ComboFieldComponent } from '../../../shared/components/combo-field/combo-field.component';
import { FieldCardComponent } from '../../../shared/components/field-card/field-card.component';
import { IconButtonComponent } from '../../../shared/components/icon-button/icon-button.component';
import { SearchFieldComponent } from '../../../shared/components/search-field/search-field.component';
import { PhIconComponent } from '../../../shared/icons/ph-icon/ph-icon.component';
import { AiAssistantService } from '../../../shared/services/ai-assistant.service';
import {
  AssistantEditorController,
  type EditorAction,
} from '../../../shared/services/assistant-editor-controller.service';
import { ConnectivityService } from '../../../shared/services/connectivity.service';
import { appendDictation } from '../../../shared/utils/append-dictation';
import { NOW, ProfessionalProfileReader } from '../../home/professional-profile';
import { DoctorContactPort } from '../../patient-registration/doctor-contact.port';
import { MEDICAL_SPECIALTIES } from '../../patient-registration/medical-specialties';
import {
  type DoctorContact,
  DoctorFieldError,
  matchDoctor,
  validatePhone,
  validateSpecialty,
  withoutDoctorTitle,
} from '../../patient-registration/responsible-doctor';
import { HypothesisOrigin } from '../patient-hub.models';
import { HypothesisSynthesizer, HypothesisWriter } from '../patient-hub-source';

/** Tamanho máximo do texto do prontuário (1K). */
export const DIAGNOSIS_MAX_LENGTH = 1000;
export const DIAGNOSIS_OFFLINE_HINT = 'Conexão necessária para sintetizar ou salvar o diagnóstico.';
export const DIAGNOSIS_EMPTY_HINT = 'Escreva o texto do prontuário antes de continuar.';
export const DIAGNOSIS_SYNTH_FAILED_HINT =
  'A síntese por IA falhou ou está indisponível. Escreva o diagnóstico manualmente e salve.';
export const DOCTOR_LIST_FAILED_HINT = 'Não foi possível carregar os médicos. Tente de novo.';
export const DOCTOR_SAVE_FAILED_HINT = 'Não foi possível trocar o médico responsável. Tente novamente.';
export const DOCTOR_FIELDS_HINT = 'Informe nome e sobrenome, a especialidade e um contato com DDD.';
export const DIAGNOSIS_TOO_LONG_HINT = 'O texto não cabe no prontuário. Encurte antes de acrescentar.';
export const DIAGNOSIS_SAVE_FAILED_HINT =
  'Não foi possível salvar o diagnóstico. O texto foi mantido; tente novamente.';

/**
 * Cadastro do Diagnóstico no painel lateral conversacional (Thiago, 2026-11-25): o texto do prontuário (até 1K) e,
 * abaixo, o médico responsável. "Sintetizar texto com IA" e "Salvar" ficam como atalhos acima do campo de mensagem e só
 * aparecem depois de haver texto. A IA ainda é provisória: se faltar, o médico escreve o diagnóstico à mão.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AvatarComponent,
    ButtonComponent,
    ComboFieldComponent,
    FieldCardComponent,
    IconButtonComponent,
    PhIconComponent,
    SearchFieldComponent,
  ],
  selector: 'app-diagnosis-editor',
  styleUrl: './diagnosis-editor.component.scss',
  templateUrl: './diagnosis-editor.component.html',
})
export class DiagnosisEditorComponent implements OnInit {
  readonly patientId = input.required<string>();
  /** Texto atual do diagnóstico (edição); vazio no primeiro cadastro. */
  readonly initialText = input('');
  readonly responsibleName = input('');
  readonly responsibleRole = input('');
  /** Chamado depois de salvar, com o texto gravado. */
  readonly saved = input<(text: string) => void>(() => undefined);
  /** Chamado quando o médico responsável é trocado (a tela atualiza o card Equipe responsável). */
  readonly doctorChanged = input<(doctor: DoctorContact) => void>(() => undefined);

  protected readonly text = signal('');
  protected readonly busy = signal(false);
  protected readonly hint = signal<string | null>(null);
  protected readonly maxLength = DIAGNOSIS_MAX_LENGTH;
  /** Médico responsável mostrado no card (vem do cadastro; troca pelo seletor). */
  protected readonly doctorName = signal('');
  protected readonly doctorRole = signal('');
  protected readonly avatarName = computed(() => withoutDoctorTitle(this.doctorName()));
  protected readonly registering = signal(false);
  /** Médico já escolhido: o usuário tocou em editar para trocar. */
  protected readonly changing = signal(false);
  /** A busca só aparece sem médico escolhido ou ao editar. */
  protected readonly picking = computed(() => this.doctorName() === '' || this.changing());
  protected readonly query = signal('');
  protected readonly doctors = signal<readonly DoctorContact[]>([]);
  protected readonly doctorHint = signal<string | null>(null);
  protected readonly specialties = MEDICAL_SPECIALTIES;
  protected readonly newName = signal('');
  protected readonly newSpecialty = signal('');
  protected readonly newPhone = signal('');
  protected readonly visibleDoctors = computed(() => {
    const q = withoutDoctorTitle(this.query()).toLowerCase();

    return this.doctors().filter(d => withoutDoctorTitle(d.name).toLowerCase().includes(q));
  });
  /** Até 3 médicos como sugestão; a busca filtra a lista toda. */
  protected readonly suggestedDoctors = computed(() => this.visibleDoctors().slice(0, 3));
  /** "Cadastrar novo médico" só aparece quando o nome digitado não é de nenhum médico da lista. */
  protected readonly canRegister = computed(() => {
    const typed = withoutDoctorTitle(this.query()).toLowerCase().trim();

    return (
      !this.registering() &&
      typed !== '' &&
      !this.doctors().some(d => withoutDoctorTitle(d.name).toLowerCase() === typed)
    );
  });
  protected readonly counter = computed(() => `${this.text().length}/${DIAGNOSIS_MAX_LENGTH}`);

  private readonly synthesizer = inject(HypothesisSynthesizer);
  private readonly writer = inject(HypothesisWriter);
  private readonly assistant = inject(AiAssistantService);
  private readonly editor = inject(AssistantEditorController);
  private readonly connectivity = inject(ConnectivityService);
  private readonly professional = inject(ProfessionalProfileReader);
  private readonly doctorPort = inject(DoctorContactPort);
  private readonly now = inject(NOW);
  /** Retorno original da IA: distingue "salvo sem editar" de "editado". */
  private aiText = '';
  private seeded = false;

  constructor() {
    effect(() => {
      const initial = this.initialText();

      if (!this.seeded) {
        this.seeded = true;
        this.text.set(initial);
        this.doctorName.set(this.responsibleName());
        this.doctorRole.set(this.responsibleRole());
      }
    });
    effect(onCleanup => {
      // O salvar só aparece depois de inserir ou editar o texto; a síntese precisa de texto.
      const actions = computed<readonly EditorAction[]>(() => [
        // Padrão dos cadastros: "Salvar" (principal, sólido) vem antes da ação secundária.
        ...(this.text().trim() !== this.initialText().trim()
          ? [{ finish: true, id: 'save', label: 'Salvar diagnóstico' }]
          : []),
        ...(this.text().trim() === '' ? [] : [{ id: 'synthesize', label: 'Sintetizar texto com IA' }]),
      ]);

      onCleanup(
        this.editor.attach({
          actions,
          placeholder: 'Escreva a sua mensagem',
          send: (message: string): boolean => this.dictate(message),
          run: (action): void => {
            if (action === 'synthesize') {
              void this.synthesize();
            } else {
              void this.save();
            }
          },
        }),
      );
    });
  }

  ngOnInit(): void {
    void this.loadDoctors();
  }

  /** Abre o cadastro do médico novo já com o nome que a pessoa digitou na busca. */
  protected startRegistering(): void {
    this.newName.set(this.query().trim());
    this.doctorHint.set(null);
    this.registering.set(true);
  }

  protected async choose(doctor: DoctorContact): Promise<void> {
    try {
      const chosen = await this.doctorPort.assign(this.patientId(), doctor);

      this.doctorName.set(chosen.name);
      this.doctorRole.set(chosen.specialty ?? 'Médico responsável');
      this.registering.set(false);
      this.changing.set(false);
      this.query.set('');
      this.doctorChanged()(chosen);
    } catch {
      this.doctorHint.set(DOCTOR_SAVE_FAILED_HINT);
    }
  }

  /** Cadastra um médico novo (só contato: nome, especialidade e WhatsApp) e já o define como responsável. */
  protected async registerDoctor(): Promise<void> {
    const name = matchDoctor(this.newName(), []);
    const specialty = validateSpecialty(this.newSpecialty());
    const phone = validatePhone(this.newPhone());

    if ('code' in name || 'code' in specialty || 'code' in phone) {
      this.doctorHint.set(DOCTOR_FIELDS_HINT);

      return;
    }
    try {
      const created = await this.doctorPort.create({
        name: this.newName().trim(),
        phone: phone.value,
        specialty: specialty.value,
      });

      this.doctors.update(list => [...list, created]);
      await this.choose(created);
      this.newName.set('');
      this.newSpecialty.set('');
      this.newPhone.set('');
    } catch (error) {
      this.doctorHint.set(error instanceof DoctorFieldError && error.message ? error.message : DOCTOR_SAVE_FAILED_HINT);
    }
  }

  protected edit(value: string): void {
    this.text.set(value);
    this.hint.set(null);
  }

  protected async synthesize(): Promise<void> {
    if (this.busy()) {
      return;
    }
    if (!this.connectivity.online()) {
      this.hint.set(DIAGNOSIS_OFFLINE_HINT);

      return;
    }
    if (this.text().trim() === '') {
      this.hint.set(DIAGNOSIS_EMPTY_HINT);

      return;
    }
    this.busy.set(true);
    this.hint.set(null);
    try {
      this.aiText = (await this.synthesizer.synthesize(this.text())).trim();
      this.text.set(this.aiText);
    } catch {
      this.aiText = '';
      this.hint.set(DIAGNOSIS_SYNTH_FAILED_HINT);
    } finally {
      this.busy.set(false);
    }
  }

  protected async save(): Promise<void> {
    const text = this.text().trim();

    if (this.busy()) {
      return;
    }
    if (!this.connectivity.online()) {
      this.hint.set(DIAGNOSIS_OFFLINE_HINT);

      return;
    }
    if (text === '') {
      this.hint.set(DIAGNOSIS_EMPTY_HINT);

      return;
    }
    this.busy.set(true);
    try {
      await this.writer.save({
        at: this.now().toISOString(),
        author: this.professional.read().name,
        origin: this.originOf(text),
        patientId: this.patientId(),
        text,
      });
      this.saved()(text);
      this.assistant.closePanel();
    } catch {
      this.hint.set(DIAGNOSIS_SAVE_FAILED_HINT);
    } finally {
      this.busy.set(false);
    }
  }

  /** Mensagem ou ditado do rodapé: vai literal para o prontuário. `false` = não entrou, o texto segue no campo. */
  private dictate(message: string): boolean {
    if (this.busy()) {
      return false;
    }
    const text = appendDictation(this.text(), message);

    if (text.length > DIAGNOSIS_MAX_LENGTH) {
      this.hint.set(DIAGNOSIS_TOO_LONG_HINT);

      return false;
    }
    this.edit(text);

    return true;
  }

  /** Lê a lista de médicos e contatos ao abrir o cadastro (a busca já vem aberta). */
  private async loadDoctors(): Promise<void> {
    try {
      this.doctors.set(await this.doctorPort.list());
    } catch {
      this.doctorHint.set(DOCTOR_LIST_FAILED_HINT);
    }
  }

  private originOf(text: string): HypothesisOrigin {
    if (this.aiText === '') {
      return 'manual';
    }

    return text === this.aiText ? 'ai' : 'ai-edited';
  }
}
