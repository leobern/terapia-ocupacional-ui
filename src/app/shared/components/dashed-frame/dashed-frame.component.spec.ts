import { TestBed } from '@angular/core/testing';

import { DashedFrameComponent } from './dashed-frame.component';

describe('DashedFrameComponent', () => {
  it('desenha o traço e leva o raio pedido', () => {
    const fixture = TestBed.createComponent(DashedFrameComponent);

    fixture.componentRef.setInput('radius', 24);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;

    expect(host.querySelector('svg rect')).not.toBeNull();
    expect(host.style.getPropertyValue('--dashed-frame-radius')).toBe('24px');
    expect(host.getAttribute('aria-hidden')).toBe('true');
  });
});
