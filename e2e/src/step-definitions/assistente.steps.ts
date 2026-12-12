import { expect, type Locator, type Page } from '@playwright/test';
import { createBdd } from 'playwright-bdd';

const { Given, When, Then } = createBdd();

const saved: string[] = [];
const received: string[] = [];

/** Token só com o formato de um JWT: o app lê o perfil dele; quem autoriza é o backend (aqui, simulado). */
function fakeToken(): string {
  const part = (value: object): string => Buffer.from(JSON.stringify(value)).toString('base64url');

  return `${part({ alg: 'none' })}.${part({ exp: 4_102_444_800, groups: ['TERAPEUTA'], usuarioId: 1 })}.e2e`;
}

const field = (page: Page, label: string): Locator => page.getByRole('textbox', { exact: true, name: label });

async function openPatientList(page: Page): Promise<void> {
  saved.length = 0;
  received.length = 0;
  await page.addInitScript(token => {
    localStorage.setItem('session.accessToken', token);
    localStorage.setItem('session.refreshToken', token);
  }, fakeToken());
  await page.route('**/api/v1/assistente/aquecer', route => route.fulfill({ status: 204 }));
  page.on('request', request => {
    if (request.method() === 'POST' && request.url().endsWith('/api/v1/pacientes')) {
      saved.push(request.url());
    }
  });
  await page.goto('patients');
  await expect(page.getByRole('heading', { name: 'Pacientes' }).first()).toBeVisible();
}

Given('que estou com o cadastro de paciente aberto', async ({ page }) => {
  await openPatientList(page);
  await page.getByRole('button', { name: 'Cadastrar paciente' }).first().click();
  await expect(field(page, 'Nome completo')).toBeVisible();
});

Given(
  'que a IA entende o nome {string}, o nascimento {string} e o leito {string}',
  async ({ page }, fullName: string, birthDate: string, bedNumber: string) => {
    await page.route('**/api/v1/assistente/preenchimentos', route =>
      route.fulfill({ json: { avisos: [], valores: { bedNumber, birthDate, fullName }, versao: '1' } }),
    );
  },
);

Given('que a IA está fora do ar', async ({ page }) => {
  await page.route('**/api/v1/assistente/preenchimentos', route =>
    route.fulfill({ json: { message: 'indisponível' }, status: 503 }),
  );
});

Given('que eu digitei {string} no campo {string}', async ({ page }, value: string, label: string) => {
  await field(page, label).fill(value);
});

When('eu envio a mensagem {string}', async ({ page }, text: string) => {
  const composer = page.getByRole('textbox', { name: 'Fale ou escreva os dados' });

  await composer.fill(text);
  await composer.press('Enter');
});

Given('que estou na lista de pacientes', async ({ page }) => {
  await openPatientList(page);
});

Given(
  'que a IA responde ao chat com o nome {string} e o leito {string}',
  async ({ page }, fullName: string, bedNumber: string) => {
    await page.route('**/api/v1/assistente/preenchimentos', route => {
      received.push((route.request().postDataJSON() as { texto: string }).texto);

      return route.fulfill({ json: { avisos: [], valores: { bedNumber, fullName }, versao: '1' } });
    });
  },
);

When('eu peço no chat {string}', async ({ page }, text: string) => {
  // no celular o primeiro é o logo do menu fechado; o último é o que está à vista nos dois tamanhos
  await page.getByRole('button', { name: 'Abrir assistente de IA' }).last().click();
  const composer = page.getByRole('textbox', { name: 'Escreva a sua mensagem' });

  await composer.fill(text);
  await composer.press('Enter');
});

Then('a IA recebeu o texto {string}', ({}, text: string) => {
  expect(received).toEqual([text]);
});

When('eu aceito o valor da IA', async ({ page }) => {
  await page.getByRole('button', { name: 'Usar o valor da IA' }).click();
});

Then('o campo {string} mostra {string}', async ({ page }, label: string, value: string) => {
  await expect(field(page, label)).toHaveValue(value);
});

Then('vejo {int} campos marcados como preenchidos pela IA', async ({ page }, count: number) => {
  await expect(page.getByText('Preenchido pela IA', { exact: true })).toHaveCount(count);
});

Then('nenhum paciente foi salvo', () => {
  expect(saved).toEqual([]);
});

Then('vejo o aviso de que a IA não conseguiu preencher', async ({ page }) => {
  await expect(page.getByText('Não consegui preencher agora.')).toBeVisible();
});
