import {
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';

import {
  STATUS_TONES,
  type StatusTone,
  toneLabel,
} from '../../../features/patient-hub/clinical-assessment/clinical-assessment.models';
import { IconButtonComponent } from '../icon-button/icon-button.component';

/** Faixa em edição: os limites ficam como texto digitado até o item ser confirmado. */
export interface EditableRange {
  readonly id: number;
  readonly from: string;
  readonly to: string;
  readonly label: string;
  readonly tone: StatusTone;
}

/**
 * Faixas de status de um item (nome, de, até e cor), opcionais: sem faixas o item guarda só chave e valor.
 * Usado pelo cadastro de itens da avaliação clínica e pelo de cards da tela do Paciente (Figma 4975:23569).
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconButtonComponent],
  selector: 'app-status-ranges-editor',
  styleUrl: './status-ranges-editor.component.scss',
  templateUrl: './status-ranges-editor.component.html',
})
export class StatusRangesEditorComponent {
  readonly ranges = input.required<readonly EditableRange[]>();
  readonly rangesChange = output<readonly EditableRange[]>();

  /** Faixa com o seletor de cor aberto. */
  protected readonly colorOpen = signal<number | null>(null);
  /** Onde as tags de cor flutuam (canto do ponto tocado, em pixels da janela). */
  protected readonly palettePosition = signal({ left: 0, top: 0 });

  private readonly scrim = viewChild<ElementRef<HTMLElement>>('scrim');

  constructor() {
    // O fundo escurecido e as tags vão para a camada superior do navegador: cobrem o sistema todo, não só o painel.
    effect(() => {
      const element = this.scrim()?.nativeElement;

      if (element !== undefined && !element.matches(':popover-open')) {
        element.showPopover();
      }
    });
  }

  protected toneName(tone: StatusTone): string {
    return toneLabel(tone);
  }

  protected text(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected add(): void {
    const id = this.ranges().reduce((max, r) => Math.max(max, r.id), 0) + 1;

    this.rangesChange.emit([...this.ranges(), { from: '', id, label: '', to: '', tone: 'alert' }]);
  }

  protected set(rangeId: number, change: Partial<Omit<EditableRange, 'id'>>): void {
    this.rangesChange.emit(this.ranges().map(r => (r.id === rangeId ? { ...r, ...change } : r)));
  }

  protected remove(rangeId: number): void {
    this.rangesChange.emit(this.ranges().filter(r => r.id !== rangeId));
    if (this.colorOpen() === rangeId) {
      this.colorOpen.set(null);
    }
  }

  /** Abre o seletor de cor sobre o ponto tocado; tocar de novo (ou no fundo) fecha. */
  protected toggleColor(rangeId: number, event: Event): void {
    if (this.colorOpen() === rangeId) {
      this.colorOpen.set(null);

      return;
    }
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();

    this.palettePosition.set({ left: Math.max(8, rect.left - 4), top: Math.max(8, rect.top - 4) });
    this.colorOpen.set(rangeId);
  }

  protected closeColor(): void {
    this.colorOpen.set(null);
  }

  /** Cores ainda não escolhidas na faixa aberta: a escolhida some da lista. */
  protected otherTones(range: EditableRange): typeof STATUS_TONES {
    return STATUS_TONES.filter(tone => tone.value !== range.tone);
  }

  protected pickTone(rangeId: number, tone: StatusTone): void {
    this.set(rangeId, { tone });
    this.colorOpen.set(null);
  }
}
