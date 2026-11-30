import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import { PhIconComponent } from '../../shared/icons/ph-icon/ph-icon.component';

/**
 * Folha "Foto do perfil" (Thiago, 2026-11-29): ao tocar na foto, pergunta se a pessoa quer tirar uma foto agora ou escolher
 * da galeria (rolo da câmera). Sobe do rodapé no celular e fica centralizada no desktop. Só escolhe o arquivo: validar e
 * enviar é de quem a usa.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PhIconComponent],
  selector: 'app-photo-source-sheet',
  styleUrl: './photo-source-sheet.component.scss',
  template: `
    @if (open()) {
      <div class="photo-sheet" role="presentation">
        <button type="button" class="photo-sheet__backdrop" aria-label="Fechar" (click)="closed.emit()"></button>
        <div class="photo-sheet__panel" role="dialog" aria-modal="true" aria-labelledby="photo-sheet-title">
          <h2 class="photo-sheet__title" id="photo-sheet-title">Foto do perfil</h2>
          <p class="photo-sheet__hint">Escolha de onde vem a foto. JPEG, PNG ou WebP, até 2 MB.</p>
          <button type="button" class="photo-sheet__option" data-testid="photo-camera" (click)="cameraInput.click()">
            <ph-icon name="camera" [size]="24" />
            Tirar foto
          </button>
          <button type="button" class="photo-sheet__option" data-testid="photo-gallery" (click)="galleryInput.click()">
            <ph-icon name="image" [size]="24" />
            Escolher da galeria
          </button>
          @if (hasPhoto()) {
            <button type="button" class="photo-sheet__option photo-sheet__option--danger" (click)="removed.emit()">
              <ph-icon name="trash" [size]="24" />
              Remover foto
            </button>
          }
          <button type="button" class="photo-sheet__cancel" (click)="closed.emit()">Cancelar</button>
          <input
            #cameraInput
            class="photo-sheet__file"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            capture="user"
            tabindex="-1"
            aria-hidden="true"
            data-testid="photo-camera-input"
            (change)="pick($event)"
          />
          <input
            #galleryInput
            class="photo-sheet__file"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            tabindex="-1"
            aria-hidden="true"
            data-testid="photo-gallery-input"
            (change)="pick($event)"
          />
        </div>
      </div>
    }
  `,
})
export class PhotoSourceSheetComponent {
  readonly open = input(false);
  readonly hasPhoto = input(false);
  readonly picked = output<File>();
  readonly removed = output();
  readonly closed = output();

  protected pick(event: Event): void {
    const field = event.target as HTMLInputElement;
    const file = field.files?.[0];

    field.value = '';
    if (file) {
      this.picked.emit(file);
    }
  }
}
