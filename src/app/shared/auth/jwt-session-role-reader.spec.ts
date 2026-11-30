import { TestBed } from '@angular/core/testing';

import { DevTokenService } from '../dev-backend/dev-token.service';
import { JwtSessionRoleReader } from './jwt-session-role-reader';
import { Role } from './session-role';

const jwt = (groups: string[]): string => `h.${btoa(JSON.stringify({ groups }))}.s`;

describe('JwtSessionRoleReader', () => {
  let reader: JwtSessionRoleReader;
  let dev: DevTokenService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [JwtSessionRoleReader] });
    reader = TestBed.inject(JwtSessionRoleReader);
    dev = TestBed.inject(DevTokenService);
  });

  afterEach(() => localStorage.clear());

  it('sem sessão e sem token de desenvolvimento não há perfil', () => {
    expect(reader.read()).toBeNull();
  });

  it('sem sessão de login (modo de teste local) o perfil vem do token de desenvolvimento', () => {
    dev.current.set(jwt(['GESTOR']));

    expect(reader.read()).toBe(Role.GESTOR);
    dev.current.set(jwt(['TERAPEUTA']));

    expect(reader.read()).toBe(Role.TERAPEUTA);
  });

  it('perfil desconhecido no token não vira perfil', () => {
    dev.current.set(jwt(['OUTRO']));

    expect(reader.read()).toBeNull();
  });
});
