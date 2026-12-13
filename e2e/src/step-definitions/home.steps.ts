import { expect } from '@playwright/test';
import { createBdd } from 'playwright-bdd';

import { signIn } from '../support/session';

const { Given, When, Then } = createBdd();

// O mock server (e2e/src/backend/server.js) já serve o caminho feliz: hospitais, censo e notificações.
Given('que a Home carrega com sucesso', async ({ page }) => {
  await signIn(page);
});

// Só a falha dos hospitais derruba a tela inteira: falha no feed ou no censo apenas marca os dados como desatualizados.
Given('que a Home falha ao carregar', async ({ page }) => {
  await signIn(page);
  await page.route('**/v1/home/hospitals', route => route.fulfill({ json: { message: 'Erro simulado' }, status: 500 }));
});

When('eu abro a tela Home', async ({ page }) => {
  await page.goto('home');
});

When('rolo até o final da lista de notificações', async ({ page }) => {
  const cards = page.locator('app-card-notify');

  // o 1º lote do mock tem 3; no celular o último só encosta no fim da lista se for levado ao topo da tela
  await expect(cards.first()).toBeVisible();
  await cards.last().evaluate(card => card.scrollIntoView());
});

Then('vejo o card de contagem com {string}', async ({ page }, texto: string) => {
  await expect(page.locator('app-card-patients')).toContainText(texto);
});

Then('vejo pelo menos 1 card de notificação', async ({ page }) => {
  await expect(page.locator('app-card-notify').first()).toBeVisible();
});

Then('um novo lote de notificações é carregado automaticamente', async ({ page }) => {
  // Mock server: 1º lote tem 3 itens (cursor "page-2"), 2º lote soma +2 = 5.
  await expect(page.locator('app-card-notify')).toHaveCount(5);
});

Then('vejo a mensagem {string}', async ({ page }, texto: string) => {
  await expect(page.locator('app-home-error')).toContainText(texto);
});

Then('vejo o botão {string}', async ({ page }, texto: string) => {
  await expect(page.getByRole('button', { name: texto })).toBeVisible();
});
