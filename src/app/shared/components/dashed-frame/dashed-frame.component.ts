import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * Traço tracejado dos estados vazios e do modo "Organizar tela" (Thiago, 2026-12-14): 1px por dentro, tracejado 6/6 e
 * cantos arredondados, igual em todo o sistema. Vai dentro de um elemento `position: relative`; não captura clique.
 * `radius` é o raio do elemento em px.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[style.--dashed-frame-radius.px]': 'radius()', 'aria-hidden': 'true' },
  selector: 'app-dashed-frame',
  styleUrl: './dashed-frame.component.scss',
  template: '<svg><rect /></svg>',
})
export class DashedFrameComponent {
  readonly radius = input(16);
}
