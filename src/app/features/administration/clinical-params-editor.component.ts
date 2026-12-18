import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';

import { ClinicalParamsService, type ParamsDto } from '../../shared/clinical-rules/clinical-params.service';
import { FieldCardComponent } from '../../shared/components/field-card/field-card.component';
import { AiAssistantService } from '../../shared/services/ai-assistant.service';
import {
  AssistantEditorController,
  type EditorAction,
} from '../../shared/services/assistant-editor-controller.service';

interface ParamField {
  readonly key: string;
  readonly label: string;
  readonly unit: string;
  readonly help: string;
}

/** Parâmetros que o gestor ajusta por hospital (nomes do backend; padrão e intervalo são validados lá). */
export const PARAM_FIELDS: readonly ParamField[] = [
  {
    help: 'Calorias e proteínas a partir daqui contam como em meta.',
    key: 'corteEmMetaPct',
    label: 'Corte de "em meta"',
    unit: '%',
  },
  { help: 'A meta baixa passa a merecer atenção.', key: 'diaAtencao', label: 'Início da atenção', unit: 'dia' },
  {
    help: 'Notifica o médico, sem bloquear a prescrição.',
    key: 'diaAcaoObrigatoria',
    label: 'Ação obrigatória',
    unit: 'dia',
  },
  { help: 'Recebido abaixo disso é destacado (NE e NP).', key: 'recebidoBaixoPct', label: 'Recebido baixo', unit: '%' },
  { help: 'Ostomia acima disso em 24 h.', key: 'altoDebitoOstomiaMl', label: 'Alto débito de ostomia', unit: 'mL' },
  {
    help: 'SNG acima disso em 24 h; também notifica.',
    key: 'altoDebitoSngMl',
    label: 'Alto débito de SNG',
    unit: 'mL',
  },
  {
    help: 'Líquidas em 24 h a partir das quais há diarreia.',
    key: 'liquidasDiarreia',
    label: 'Evacuações líquidas',
    unit: '',
  },
  { help: 'Base do peso ideal.', key: 'imcReferencia', label: 'IMC de referência', unit: 'kg/m²' },
  {
    help: '0,25 ou 0,33 (a confirmar com a equipe).',
    key: 'fatorPesoAjustado',
    label: 'Fator do peso ajustado',
    unit: '',
  },
  {
    help: '1 = a conduta "manter" não vai para a fila de lançar no sistema do hospital; 0 = vai.',
    key: 'mantidaNaoLancar',
    label: 'Manter dispensa lançar',
    unit: '',
  },
  { help: 'Prazo para reavaliar triagens.', key: 'prazoReavaliacaoDias', label: 'Reavaliação', unit: 'dias' },
  { help: 'Limite inferior da faixa-alvo.', key: 'glicemiaMinima', label: 'Glicemia mínima', unit: 'mg/dL' },
  { help: 'Limite superior da faixa-alvo.', key: 'glicemiaMaxima', label: 'Glicemia máxima', unit: 'mg/dL' },
];

export const PARAMS_SAVE_FAILED = 'Não foi possível salvar os parâmetros. Confira os valores e tente de novo.';
export const PARAMS_LOAD_FAILED = 'Não foi possível carregar os parâmetros deste hospital.';

/**
 * Parâmetros clínicos do hospital no painel lateral conversacional: um card por parâmetro, com o valor vigente. O chip
 * verde de salvar só aparece depois que algum valor muda; só o que mudou é enviado.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FieldCardComponent],
  selector: 'app-clinical-params-editor',
  styleUrl: './hospital-editor.component.scss',
  templateUrl: './clinical-params-editor.component.html',
})
export class ClinicalParamsEditorComponent {
  readonly hospitalId = input.required<number>();
  /** Chamado depois de salvar. */
  readonly saved = input<(() => void) | null>(null);

  protected readonly fields = PARAM_FIELDS;
  protected readonly values = signal<Readonly<Record<string, string>>>({});
  protected readonly error = signal<string | null>(null);
  protected readonly saving = signal(false);

  private readonly service = inject(ClinicalParamsService);
  private readonly assistant = inject(AiAssistantService);
  private readonly editor = inject(AssistantEditorController);
  private original: Readonly<Record<string, string>> = {};
  private loaded = false;

  constructor() {
    effect(() => {
      const id = this.hospitalId();

      if (!this.loaded) {
        this.loaded = true;
        void this.load(id);
      }
    });
    effect(onCleanup => {
      const actions = computed<readonly EditorAction[]>(() =>
        this.changed().length > 0 ? [{ finish: true, id: 'save', label: 'Salvar parâmetros' }] : [],
      );

      onCleanup(
        this.editor.attach({ actions, placeholder: 'Escreva a sua mensagem', run: (): void => void this.save() }),
      );
    });
  }

  protected set(key: string, value: string): void {
    this.values.update(v => ({ ...v, [key]: value }));
    this.error.set(null);
  }

  private changed(): readonly string[] {
    return Object.keys(this.values()).filter(key => this.values()[key] !== this.original[key]);
  }

  private async load(id: number): Promise<void> {
    try {
      const dto = await this.service.readRaw(id);

      this.original = Object.fromEntries(
        Object.entries(dto).map(([key, value]) => [key, String(value).replace('.', ',')]),
      );
      this.values.set(this.original);
    } catch {
      this.error.set(PARAMS_LOAD_FAILED);
    }
  }

  private async save(): Promise<void> {
    if (this.saving()) {
      return;
    }
    const changes: Record<string, number> = {};

    for (const key of this.changed()) {
      const number = Number(String(this.values()[key]).replace(',', '.'));

      if (!Number.isFinite(number)) {
        this.error.set(PARAMS_SAVE_FAILED);

        return;
      }
      changes[key] = number;
    }
    this.saving.set(true);
    try {
      await this.service.save(this.hospitalId(), changes satisfies ParamsDto);
      this.saved()?.();
      this.assistant.closePanel();
    } catch {
      this.error.set(PARAMS_SAVE_FAILED);
    } finally {
      this.saving.set(false);
    }
  }
}
