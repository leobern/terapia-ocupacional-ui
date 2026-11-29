import { scrollToTop } from './scroll-to-top';

describe('scrollToTop', () => {
  let host: HTMLElement;

  afterEach(() => host.remove());

  it('rola a área rolável até o elemento', () => {
    host = document.createElement('div');
    host.style.cssText = 'overflow-y:auto;height:50px';
    host.innerHTML =
      '<div style="height:200px"></div><p id="alvo" style="margin:0">alvo</p><div style="height:400px"></div>';
    document.body.append(host);
    const scrollTo = jasmine.createSpy('scrollTo');

    host.scrollTo = scrollTo;
    scrollToTop(host.querySelector('#alvo') as HTMLElement);

    expect(scrollTo).toHaveBeenCalledWith({ behavior: 'smooth', top: 200 });
  });

  it('sem área rolável, usa scrollIntoView', () => {
    host = document.createElement('div');
    host.innerHTML = '<p id="alvo">alvo</p>';
    document.body.append(host);
    const alvo = host.querySelector('#alvo') as HTMLElement;
    const scrollIntoView = jasmine.createSpy('scrollIntoView');

    alvo.scrollIntoView = scrollIntoView;
    scrollToTop(alvo);

    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
  });
});
