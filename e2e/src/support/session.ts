import type { Page } from '@playwright/test';

/** Token só com o formato de um JWT: o app lê o perfil dele; quem autoriza é o backend (aqui, simulado). */
function fakeToken(): string {
  const part = (value: object): string => Buffer.from(JSON.stringify(value)).toString('base64url');

  return `${part({ alg: 'none' })}.${part({ exp: 4_102_444_800, groups: ['TERAPEUTA'], usuarioId: 1 })}.e2e`;
}

/** Abre o app já com sessão de terapeuta: sem ela toda rota leva ao login. */
export async function signIn(page: Page): Promise<void> {
  await page.addInitScript(token => {
    localStorage.setItem('session.accessToken', token);
    localStorage.setItem('session.refreshToken', token);
  }, fakeToken());
}
