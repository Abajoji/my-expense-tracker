/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script run with node */
const { chromium } = require('playwright');
const BASE = 'http://localhost:3200';
const b64u = (s) => Buffer.from(s).toString('base64url');
const now = Math.floor(Date.now() / 1000);
const jwt = [b64u(JSON.stringify({ alg: 'HS256', typ: 'JWT' })), b64u(JSON.stringify({ sub: '11111111-1111-4111-8111-111111111111', exp: now + 36000, iat: now, role: 'authenticated', aud: 'authenticated', email: 'test@example.test', session_id: 's1' })), 'sig'].join('.');
const session = { access_token: jwt, refresh_token: 'r', expires_at: now + 36000, expires_in: 36000, token_type: 'bearer', user: { id: '11111111-1111-4111-8111-111111111111', aud: 'authenticated', role: 'authenticated', email: 'test@example.test', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01' } };
const cookieVal = 'base64-' + b64u(JSON.stringify(session));
const problems = [];
(async () => {
  const b = await chromium.launch();
  for (const dataset of (process.argv[2] || 'empty,full').split(',')) {
    await fetch('http://localhost:54329/__dataset?d=' + dataset);
    for (const vp of [{ width: 390, height: 844, n: 'm' }, { width: 1280, height: 900, n: 'd' }]) {
      const ctx = await b.newContext({ viewport: { width: vp.width, height: vp.height }, colorScheme: 'dark' });
      await ctx.addCookies([{ name: 'sb-localhost-auth-token', value: cookieVal, domain: 'localhost', path: '/' }]);
      const p = await ctx.newPage();
      let where = '';
      p.on('pageerror', (e) => problems.push(`[${dataset}/${vp.n}] ${where} PAGEERROR ${e.message.slice(0, 300)}`));
      p.on('console', (m) => { if (m.type() === 'error' && !(where === 'withdraw too much' && /status of 400/.test(m.text())) && !/Failed to load resource.*(sign|storage)/.test(m.text())) problems.push(`[${dataset}/${vp.n}] ${where} CONSOLE ${m.text().slice(0, 300)}`); });
      const check = async (label) => {
        where = label;
        await p.waitForTimeout(900);
        const txt = await p.evaluate(() => document.body.innerText);
        if (/couldn.t load|didn.t load properly|Application error|Unhandled Runtime/i.test(txt)) problems.push(`[${dataset}/${vp.n}] ${label} ERROR SCREEN`);
        if (/couldn.t be drawn/.test(txt)) problems.push(`[${dataset}/${vp.n}] ${label} CHART FALLBACK`);
        if (/NaN|undefined|Infinity|\[object Object\]/.test(txt)) problems.push(`[${dataset}/${vp.n}] ${label} BAD TEXT: ${(txt.match(/.{0,40}(NaN|undefined|Infinity|\[object Object\]).{0,40}/) || [''])[0]}`);
        const overflow = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        if (overflow > 2) problems.push(`[${dataset}/${vp.n}] ${label} HORIZONTAL OVERFLOW ${overflow}px`);
        await p.screenshot({ path: `/tmp/sw-${dataset}-${vp.n}-${label.replace(/\W+/g, '_')}.png`, fullPage: true });
      };
      const go = async (path) => { where = path; await p.goto(BASE + path, { waitUntil: 'networkidle' }); await check(path); };
      const tryClick = async (sel, label) => { try { await p.locator(sel).first().click({ timeout: 2500 }); await check(label); } catch (e) { problems.push(`[${dataset}/${vp.n}] could not click ${label}: ${e.message.split('\n')[0]}`); } };
      const esc = async () => { await p.keyboard.press('Escape'); await p.waitForTimeout(300); };

      await go('/dashboard');
      if (await p.getByText('Save and start').count()) {
        await check('onboarding');
        await p.getByPlaceholder('e.g. 1', { exact: true }).fill('25'); await p.getByPlaceholder('e.g. 50000', { exact: true }).fill('40000');
        await p.getByPlaceholder('Rent', { exact: true }).fill('Rent'); await p.getByPlaceholder('15000', { exact: true }).fill('12000'); await p.getByPlaceholder('5', { exact: true }).fill('5');
        await p.getByPlaceholder('Emergency fund', { exact: true }).fill('Emergency fund'); await p.getByPlaceholder('100000', { exact: true }).fill('100000');
        await tryClick('button:has-text("Save and start")', 'onboarding save'); await p.waitForTimeout(1200); await check('after onboarding');
      }
      try { await p.getByLabel('Quick add').fill('lunch 120, auto 40'); await p.keyboard.press('Enter'); await p.waitForTimeout(600); await check('quick add drafts'); } catch (e) { problems.push(`[${dataset}/${vp.n}] quick add missing: ${e.message.split('\n')[0]}`); }
      await tryClick('button:has-text("Save all 2")', 'quick add save'); await p.waitForTimeout(800); await check('quick add saved');
      for (const per of ['Today', 'This week', 'This year']) { try { await p.getByRole('button', { name: per, exact: true }).first().click({ timeout: 1500 }); await check('/dashboard ' + per); } catch {} }
      await p.mouse.click(5, 300); await p.keyboard.press('n'); await check('add modal (N)'); 
      await p.getByLabel(/Amount/).fill('12.50').catch(() => {});
      await p.locator('input[list="tx-history"]').fill('Groceries').catch(() => {});
      await check('add modal filled');
      await esc();
      await tryClick('button[aria-label="Ask the assistant"]', 'assistant open');
      for (const q of ['Where did I spend the most last month?', 'Any unusual spending?', 'When will I reach my savings goal?', 'xyz nonsense ???', 'my friend wants to build 100k usd', 'I want to save 5 lakh in 2 years', 'spent 450 on Swiggy and 200 petrol', 'What should I invest in with no loss?', 'chai 20 aur auto 80 yesterday by upi']) {
        await p.getByLabel('Ask a question').fill(q); await p.keyboard.press('Enter'); await p.waitForTimeout(1200); await check('assistant: ' + q);
      }
      await tryClick('button:has-text("Save all 2")', 'assistant save drafts'); await p.waitForTimeout(800); await check('assistant drafts saved');
      await tryClick('button:has-text("Create goal")', 'assistant create goal'); await p.waitForTimeout(800); await check('assistant goal confirmed');
      await tryClick('button[aria-label="Close assistant"]', 'assistant close');
      await go('/transactions');
      if (dataset === 'full') { await tryClick('li button.text-left', 'edit transaction'); await esc(); }
      await go('/payoff');
      if (dataset === 'full') {
        await tryClick('button:has-text("Create my calendar link")', 'calendar link'); await p.waitForTimeout(500); await check('calendar link created');
        await tryClick('button:has-text("Mark paid")', 'mark paid'); await p.waitForTimeout(500); await check('marked paid');
        await tryClick('button[aria-label="Edit debt"]', 'edit debt'); await check('debt form with remind'); await esc();
      }
      await go('/insights');
      for (const t of ['Categories', 'Budget vs actual', 'Monthly summary']) { await tryClick(`button:has-text("${t}")`, 'insights ' + t); }
      await tryClick('button[aria-label="Previous month"]', 'insights prev month');
      await go('/plan');
      try { await p.getByRole('button', { name: 'This month', exact: true }).first().click({ timeout: 1500 }); await check('plan this month'); } catch {}
      try { await p.getByLabel(/needs %/i).fill('70'); await check('plan split invalid'); } catch {}
      if (dataset === 'full') await tryClick('button:has-text("Track as bill")', 'track subscription').catch(() => {});
      await go('/grow');
      try { await p.getByPlaceholder('0', { exact: true }).fill('99999999999'); await p.locator('body').click({ position: { x: 5, y: 5 } }); await check('grow huge cash'); } catch {}
      try { await p.getByRole('button', { name: 'Buy more', exact: true }).click({ timeout: 1500 }); await check('grow risk high'); } catch {}
      try { await p.getByPlaceholder('e.g. 2000').fill('5000'); await check('grow prepay'); } catch {}
      await go('/invest');
      await tryClick('ul li button:has-text("Put in")', 'invest modal');
      await tryClick('[role="dialog"] button:text-is("Put in")', 'invested'); await p.waitForTimeout(800); await check('invest holding');
      await tryClick('button:text-is("When to invest or withdraw")', 'when tab with holding'); await tryClick('button:text-is("Practise")', 'practise tab');
      await tryClick('button:text-is("Withdraw")', 'withdraw modal');
      await p.locator('[role="dialog"] input').fill('999999999'); await tryClick('[role="dialog"] button:text-is("Withdraw")', 'withdraw too much');
      if (!(await p.getByText("You can't withdraw more than it's worth now.").count())) problems.push(`[${dataset}/${vp.n}] over-withdrawal not refused`);
      await p.locator('[role="dialog"] input').fill('100.50'); await tryClick('[role="dialog"] button:text-is("Withdraw")', 'withdrew some'); await p.waitForTimeout(800);
      await tryClick('button:text-is("Withdraw")', 'withdraw modal 2'); await tryClick('button:text-is("Withdraw all")', 'withdrew all'); await p.waitForTimeout(800);
      if (!(await p.getByText('Everything has been taken out.').count())) problems.push(`[${dataset}/${vp.n}] withdraw all left something behind`);
      await p.getByLabel('Search funds').fill('test'); await tryClick('button:has-text("Search")', 'fund search'); await p.waitForTimeout(500); await tryClick('button:text-is("Look")', 'fund details'); await esc();
      await tryClick('button:has-text("Start over")', 'start over'); await tryClick('button:has-text("Clear practice money")', 'started over'); await p.waitForTimeout(800); await check('invest cleared');
      await tryClick('button:text-is("When to invest or withdraw")', 'when tab empty');
      await go('/budgets');
      await go('/goals');
      await tryClick('button:has-text("New goal"), button:has-text("Create goal")', 'new goal'); await esc();
      await go('/recurring');
      await go('/payoff');
      await tryClick('button:has-text("Add debt")', 'add debt'); await esc();
      if (dataset === 'full') { await p.getByPlaceholder('0.00').first().fill('abc'); await p.locator('body').click({ position: { x: 5, y: 5 } }); await check('payoff bad extra'); }
      await go('/reports');
      for (const t of ['Quarterly', 'Annual', 'Monthly']) { try { await p.getByRole('button', { name: t, exact: true }).first().click({ timeout: 1500 }); await check('reports ' + t); } catch {} }
      await go('/categories');
      await go('/settings');
      try { await p.getByLabel('Day of the month').fill('31'); await p.locator('body').click({ position: { x: 5, y: 5 } }); await p.waitForTimeout(400); await check('settings payday'); await p.getByLabel('How often are you paid?').selectOption('weekly'); await p.locator('select:has(option:text-is("Pick a day"))').selectOption('5'); await p.waitForTimeout(400); await check('settings weekly'); await p.getByLabel('How often are you paid?').selectOption('twice_monthly'); await p.getByLabel('First payday').fill('15'); await p.getByLabel('Second payday').fill('31'); await p.locator('body').click({ position: { x: 5, y: 5 } }); await p.waitForTimeout(400); await check('settings twice monthly'); await p.getByLabel('How often are you paid?').selectOption('biweekly'); await p.getByLabel('Your last payday').fill('2026-12-11'); await p.waitForTimeout(400); await check('settings biweekly'); await p.getByLabel('How often are you paid?').selectOption('monthly'); await p.waitForTimeout(400); } catch (e) { problems.push(`[${dataset}/${vp.n}] payday field: ${e.message.split('\n')[0]}`); }
      await tryClick('button:has-text("Delete my data…")', 'delete my data modal'); await p.getByPlaceholder('DELETE').fill('nope').catch(() => {}); await check('delete modal typed'); await tryClick('button:has-text("Cancel")', 'delete modal cancel');
      await go('/does-not-exist');
      await ctx.close();
    }
  }
  // signed-out pages
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  let where = '';
  p.on('pageerror', (e) => problems.push(`[anon] ${where} PAGEERROR ${e.message.slice(0, 300)}`));
  for (const path of ['/', '/login', '/signup', '/forgot-password', '/reset-password', '/login?error=x&notice=y', '/privacy', '/dashboard']) { where = path; await p.goto(BASE + path, { waitUntil: 'networkidle' }); await p.waitForTimeout(500); const txt = await p.evaluate(() => document.body.innerText); if (/couldn.t load|didn.t load properly/i.test(txt)) problems.push(`[anon] ${path} ERROR SCREEN`); const o = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); if (o > 2) problems.push(`[anon] ${path} OVERFLOW ${o}`); }
  await b.close();
  console.log(problems.length ? [...new Set(problems)].join('\n') : 'NO PROBLEMS');
})();
