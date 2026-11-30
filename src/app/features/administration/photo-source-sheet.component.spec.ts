import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { PhotoSourceSheetComponent } from './photo-source-sheet.component';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PhotoSourceSheetComponent],
  template: `<app-photo-source-sheet
    [open]="open()"
    [hasPhoto]="hasPhoto()"
    (picked)="picked.push($event)"
    (removed)="removed = removed + 1"
    (closed)="closed = closed + 1"
  />`,
})
class HostComponent {
  readonly open = signal(true);
  readonly hasPhoto = signal(false);
  readonly picked: File[] = [];
  removed = 0;
  closed = 0;
}

describe('PhotoSourceSheetComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let el: HTMLElement;
  const q = (selector: string): HTMLElement | null => el.querySelector(selector);

  beforeEach(() => {
    fixture = TestBed.createComponent(HostComponent);
    el = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  });

  it('fechada não mostra nada; aberta pergunta tirar foto ou escolher da galeria', () => {
    expect(el.textContent).toContain('Tirar foto');
    expect(el.textContent).toContain('Escolher da galeria');
    expect(q('[data-testid="photo-camera-input"]')?.getAttribute('capture')).toBe('user');
    expect(q('[data-testid="photo-gallery-input"]')?.hasAttribute('capture')).toBeFalse();
    fixture.componentInstance.open.set(false);
    fixture.detectChanges();

    expect(q('.photo-sheet')).toBeNull();
  });

  it('os botões abrem os seletores de arquivo (câmera e galeria)', () => {
    const cameraInput = q('[data-testid="photo-camera-input"]') as HTMLInputElement;
    const galleryInput = q('[data-testid="photo-gallery-input"]') as HTMLInputElement;

    spyOn(cameraInput, 'click');
    spyOn(galleryInput, 'click');

    q('[data-testid="photo-camera"]')?.click();
    q('[data-testid="photo-gallery"]')?.click();

    expect(cameraInput.click).toHaveBeenCalledTimes(1);
    expect(galleryInput.click).toHaveBeenCalledTimes(1);
  });

  it('escolher um arquivo emite a foto; sem arquivo não emite', () => {
    const input = q('[data-testid="photo-gallery-input"]') as HTMLInputElement;
    const transfer = new DataTransfer();

    transfer.items.add(new File(['x'], 'a.png', { type: 'image/png' }));
    input.files = transfer.files;
    input.dispatchEvent(new Event('change'));

    expect(fixture.componentInstance.picked.length).toBe(1);
    input.dispatchEvent(new Event('change'));

    expect(fixture.componentInstance.picked.length).toBe(1);
  });

  it('Remover foto só existe com foto; Cancelar e o fundo fecham', () => {
    expect(el.textContent).not.toContain('Remover foto');
    fixture.componentInstance.hasPhoto.set(true);
    fixture.detectChanges();
    (
      Array.from(el.querySelectorAll('button')).find(b => b.textContent.includes('Remover foto')) as HTMLElement
    ).click();
    (Array.from(el.querySelectorAll('button')).find(b => b.textContent.includes('Cancelar')) as HTMLElement).click();
    (q('.photo-sheet__backdrop') as HTMLElement).click();

    expect(fixture.componentInstance.removed).toBe(1);
    expect(fixture.componentInstance.closed).toBe(2);
  });
});
