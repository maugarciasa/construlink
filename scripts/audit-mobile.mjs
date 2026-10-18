import { chromium } from '@playwright/test';
import fs from 'fs';
import path from 'path';

const OUT_DIR = path.resolve('dogfood-output/mobile');
if (!fs.existsSync(OUT_DIR)) {
  fs.mkdirSync(OUT_DIR, { recursive: true });
}

async function runMobileAudit() {
  const browser = await chromium.launch({ headless: true });
  // Simulate iPhone 14 (390 x 844, DPR 3, touch enabled)
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
  });

  const page = await context.newPage();
  const workId = '00000000-0000-4000-8000-0000000000e1';

  try {
    // 1. Landing Mobile
    console.log('Auditando Landing Page no mobile...');
    await page.goto('http://localhost:3000/', { waitUntil: 'networkidle' });
    await page.screenshot({ path: path.join(OUT_DIR, '01-landing-mobile.png'), fullPage: false });

    // 2. Entrar Mobile
    console.log('Auditando tela de login...');
    await page.goto('http://localhost:3000/entrar', { waitUntil: 'networkidle' });
    await page.screenshot({ path: path.join(OUT_DIR, '02-entrar-mobile.png'), fullPage: false });

    // Login
    await page.fill('#email', 'dev@construlink.test');
    await page.fill('#password', 'dev-local-only-123');
    await page.click('button[type="submit"]');
    await page.waitForURL(url => !url.pathname.includes('/entrar'), { timeout: 15000 });

    // 3. Obras Mobile
    console.log('Auditando /obras...');
    await page.goto('http://localhost:3000/obras', { waitUntil: 'networkidle' });
    await page.screenshot({ path: path.join(OUT_DIR, '03-obras-mobile.png'), fullPage: false });

    // 4. Dashboard da Obra Mobile
    console.log('Auditando Dashboard da Obra...');
    await page.goto(`http://localhost:3000/obras/${workId}`, { waitUntil: 'networkidle' });
    await page.screenshot({ path: path.join(OUT_DIR, '04-dashboard-mobile.png'), fullPage: false });

    // 5. Drawer de navegação "Mais"
    console.log('Auditando Drawer Mobile...');
    const moreBtn = page.locator('button.mobile-bottom-button, button:has-text("Mais")').first();
    if (await moreBtn.count() > 0) {
      await moreBtn.click();
      await page.waitForTimeout(500);
      await page.screenshot({ path: path.join(OUT_DIR, '05-drawer-open-mobile.png'), fullPage: false });
      // Fechar drawer
      const closeBtn = page.locator('button[aria-label="Fechar navegação"]').first();
      if (await closeBtn.count() > 0) await closeBtn.click();
      await page.waitForTimeout(300);
    }

    // 6. Despesas Mobile
    console.log('Auditando Despesas Listagem...');
    await page.goto(`http://localhost:3000/obras/${workId}/despesas`, { waitUntil: 'networkidle' });
    await page.screenshot({ path: path.join(OUT_DIR, '06-despesas-list-mobile.png'), fullPage: false });

    // 7. Nova Despesa Mobile
    console.log('Auditando Nova Despesa...');
    await page.goto(`http://localhost:3000/obras/${workId}/despesas/nova`, { waitUntil: 'networkidle' });
    await page.screenshot({ path: path.join(OUT_DIR, '07-despesa-nova-mobile.png'), fullPage: false });

    // 8. Orçamento Mobile
    console.log('Auditando Orçamento...');
    await page.goto(`http://localhost:3000/obras/${workId}/orcamento`, { waitUntil: 'networkidle' });
    await page.screenshot({ path: path.join(OUT_DIR, '08-orcamento-mobile.png'), fullPage: false });

    // 9. Modo Escuro no Mobile
    console.log('Auditando Modo Escuro...');
    await page.evaluate(() => document.documentElement.dataset.theme = 'dark');
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(OUT_DIR, '09-dark-mode-dashboard-mobile.png'), fullPage: false });

    // Análise de métricas de design computadas no cliente
    const designAudit = await page.evaluate(() => {
      const inputs = Array.from(document.querySelectorAll('input, select, textarea'));
      const inputFontSizes = inputs.map(i => ({
        tag: i.tagName,
        id: i.id || i.name,
        fontSize: window.getComputedStyle(i).fontSize,
        height: window.getComputedStyle(i).height
      }));

      const buttons = Array.from(document.querySelectorAll('button, a.mobile-bottom-item, a.ui-button'));
      const touchTargets = buttons.slice(0, 15).map(b => {
        const rect = b.getBoundingClientRect();
        return {
          text: (b.innerText || b.getAttribute('aria-label') || '').slice(0, 20).trim(),
          width: Math.round(rect.width),
          height: Math.round(rect.height)
        };
      });

      return {
        inputFontSizes,
        touchTargets
      };
    });

    console.log('Design Audit Metrics:', JSON.stringify(designAudit, null, 2));

  } finally {
    await browser.close();
  }
}

runMobileAudit();
