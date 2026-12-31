/**
 * NMW.1F.C.1142.7EA — Especificação E2E Smoke compatível com Playwright.
 * Referência: https://github.com/microsoft/playwright
 *
 * Executável com: npx playwright test (após instalar @playwright/test e navegadores).
 */
export const PLAYWRIGHT_SMOKE_SCENARIOS = [
  {
    id: 'home-and-title',
    name: 'Carrega a página inicial com título e cabeçalho visíveis',
    path: '/',
  },
  {
    id: 'updates-modal-and-pdf',
    name: 'Abre a Central de Updates, lista os IDs NMW/GEW e visualiza o PDF de origem embutido',
    path: '/',
  },
  {
    id: 'background-log-and-txt-download',
    name: 'Abre o Log de Fundo e aciona o download em arquivo .txt',
    path: '/',
  },
  {
    id: 'category-explorer',
    name: 'Navega para o Explorador de Categorias e expande grupos gerais e administrativos',
    path: '/#/special/Categories',
  },
];

export async function runPlaywrightSmokeSuite() {
  const { test, expect } = await import('@playwright/test');

  test.describe('NotMediaWiki — Smoke E2E (NMW.1F.C.1142.7EA)', () => {
    test('carrega a página inicial com título correto', async ({ page }) => {
      await page.goto('/');
      await expect(page).toHaveTitle(/NotMediaWiki/i);
      await expect(page.locator('#root')).toBeVisible();
    });

    test('abre o modal de Updates e exibe o PDF de origem', async ({ page }) => {
      await page.goto('/');
      const trigger = page.getByRole('button', { name: /Updates|IDs de Update/i }).first();
      await trigger.click();
      await expect(page.getByTestId('updates-report-modal')).toBeVisible();
      await expect(page.getByText('NMW.1F.C.1144.7EA')).toBeVisible();
      await page.getByTestId('open-source-pdf-nmw-2026-12-31').click();
      await expect(page.getByTestId('updates-pdf-viewer')).toBeVisible();
    });

    test('abre o Log de Fundo e exibe botão de download TXT', async ({ page }) => {
      await page.goto('/');
      const logBtn = page.getByRole('button', { name: /Log de Fundo/i }).first();
      await logBtn.click();
      await expect(page.getByTestId('background-log-modal')).toBeVisible();
      await expect(page.getByTestId('background-log-download-txt-btn')).toBeVisible();
    });
  });
}

if (process.env.PLAYWRIGHT_TEST_WORKER_INDEX !== undefined) {
  await runPlaywrightSmokeSuite();
}
