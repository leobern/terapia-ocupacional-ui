import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { devTokenInterceptor } from './dev-token.interceptor';
import { DevTokenService } from './dev-token.service';

describe('devTokenInterceptor + DevTokenService', () => {
  let http: HttpClient;
  let controller: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withInterceptors([devTokenInterceptor])), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpClient);
    controller = TestBed.inject(HttpTestingController);
  });

  afterEach(() => controller.verify());

  it('busca o token uma vez e o envia como Bearer nas chamadas à API', () => {
    http.get('/api/v1/a').subscribe();
    controller.expectOne('/api/v1/dev/token?email=mariana.rezende@conductia.com').flush({ accessToken: 'jwt-teste' });
    const first = controller.expectOne('/api/v1/a');

    expect(first.request.headers.get('Authorization')).toBe('Bearer jwt-teste');
    first.flush({});

    http.get('/api/v1/b').subscribe();
    const second = controller.expectOne('/api/v1/b');

    expect(second.request.headers.get('Authorization')).toBe('Bearer jwt-teste');
    second.flush({});
  });

  it('não adiciona token a chamadas fora da API', () => {
    http.get('/assets/x.json').subscribe();
    const request = controller.expectOne('/assets/x.json');

    expect(request.request.headers.has('Authorization')).toBeFalse();
    request.flush({});
  });

  it('não sobrescreve um Authorization já definido (sessão real)', () => {
    http.get('/api/v1/c', { headers: { Authorization: 'Bearer real' } }).subscribe();
    const request = controller.expectOne('/api/v1/c');

    expect(request.request.headers.get('Authorization')).toBe('Bearer real');
    request.flush({});
  });

  describe('usuário de desenvolvimento (?usuario=)', () => {
    const key = DevTokenService.storageKey;

    afterEach(() => {
      localStorage.removeItem(key);
      window.history.replaceState(null, '', window.location.pathname);
    });

    it('sem escolha usa a Mariana; ?usuario=gestor guarda o gestor (menus de Farmácia e Equipe) e vale depois', () => {
      localStorage.removeItem(key);

      expect(DevTokenService.currentEmail()).toBe('mariana.rezende@conductia.com');
      window.history.replaceState(null, '', `${window.location.pathname}?usuario=gestor`);

      expect(DevTokenService.currentEmail()).toBe('gestor@conductia.com');
      window.history.replaceState(null, '', window.location.pathname);

      expect(DevTokenService.currentEmail()).toBe('gestor@conductia.com');
    });

    it('?usuario=mariana volta ao padrão e nome desconhecido é ignorado', () => {
      localStorage.setItem(key, 'gestor@conductia.com');
      window.history.replaceState(null, '', `${window.location.pathname}?usuario=desconhecido`);

      expect(DevTokenService.currentEmail()).toBe('gestor@conductia.com');
      window.history.replaceState(null, '', `${window.location.pathname}?usuario=mariana`);

      expect(DevTokenService.currentEmail()).toBe('mariana.rezende@conductia.com');
    });

    it('sem acesso ao armazenamento cai na Mariana', () => {
      spyOn(Storage.prototype, 'getItem').and.throwError('bloqueado');

      expect(DevTokenService.currentEmail()).toBe('mariana.rezende@conductia.com');
    });
  });
});
