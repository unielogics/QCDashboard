const fs = require('node:fs/promises');
const path = require('node:path');
const { createRequire } = require('node:module');
const { execFileSync } = require('node:child_process');
const assert = require('node:assert/strict');
const repo = process.cwd(), req = createRequire(path.join(repo, 'package.json'));
const esbuild = createRequire(createRequire(req.resolve('vitest/package.json')).resolve('vite/package.json'))('esbuild');
const { chromium, expect } = req('@playwright/test');
const ORIGIN = 'https://program-settings.test';
const out = process.env.QC_PROGRAM_SETTINGS_ARTIFACT_DIR || path.join(repo, 'artifacts', 'program-settings-qa');
const status = { checks: [], errors: [], live_mutations: 0 };
(async () => {
  await fs.mkdir(out, { recursive: true });
  const mocks = {
    '@clerk/nextjs': `const getToken=async()=> 'synthetic-token'; const auth={getToken,isLoaded:true,isSignedIn:true}; export const useAuth=()=>auth; export const useUser=()=>({isLoaded:true,user:{id:'synthetic-staff'}});`,
    '@/hooks/useApi': `const call=async(path)=>path==='/form-kinds'?{kinds:[],version:'fixture'}:[]; export const useAuthedApi=()=>call; export const useCurrentUser=()=>({authReady:true,authScope:'synthetic',data:{id:'synthetic-staff',role:'super_admin'}});`,
    'next/link': `export default function Link({href,children,...props}){return <a href={href} {...props}>{children}</a>}`,
  };
  await esbuild.build({ stdin: { resolveDir: repo, loader: 'tsx', contents: `import React from 'react'; import{createRoot}from'react-dom/client';import{QueryClient,QueryClientProvider}from'@tanstack/react-query';import{ConfirmationProvider}from'@/components/design-system/ConfirmationProvider';import{FundingProgramsSection}from'@/components/settings/FundingProgramsSection';import{BlueprintConfigurationHealth}from'@/components/settings/FundingProgramBlueprintSettings';
    const call=async(path)=>{const response=await fetch('/api/v1'+path);if(!response.ok)throw new Error('Health check failed');return response.json()};
    const isConnections=new URLSearchParams(window.location.search).get('section')==='connections';
    const client=new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}});createRoot(document.getElementById('root')).render(<QueryClientProvider client={client}><ConfirmationProvider><div className='app' style={{display:'block',minHeight:'100vh',padding:16,fontFamily:'Arial,sans-serif'}}>{isConnections?<BlueprintConfigurationHealth call={call} publicPlaybookOnly/>:<FundingProgramsSection/>}</div></ConfirmationProvider></QueryClientProvider>);` },
    outfile: path.join(out, 'app.js'), bundle: true, platform: 'browser', format: 'iife', jsx: 'automatic', nodePaths: [path.join(repo, 'node_modules')], alias: { '@': path.join(repo, 'src') },
    define: { 'process.env': JSON.stringify({ NODE_ENV: 'development', NEXT_PUBLIC_API_URL: ORIGIN }) }, loader: { '.module.css': 'local-css' }, logLevel: 'silent',
    plugins: [{ name: 'isolated-fixtures', setup(build) { build.onResolve({ filter: /.*/ }, args => mocks[args.path] ? { path: args.path, namespace: 'fixture' } : undefined); build.onLoad({ filter: /.*/, namespace: 'fixture' }, args => ({ contents: mocks[args.path], loader: 'tsx', resolveDir: repo })); } }],
  });
  execFileSync(process.execPath, [req.resolve('tailwindcss/lib/cli.js'), '-i', path.join(repo, 'src/app/globals.css'), '-o', path.join(out, 'globals.css')], { cwd: repo, stdio: 'ignore' });
  const [script, css, globals, extras] = await Promise.all(['app.js', 'app.css', 'globals.css'].map(name => fs.readFile(path.join(out, name))).concat(fs.readFile(path.join(repo, 'src/app/app-extras.css'))));
  const browser = await chromium.launch({ headless: true, ...(process.env.CI ? {} : { channel: process.env.PLAYWRIGHT_CHANNEL || 'msedge' }) });
  try {
    for (const width of [1440, 390]) {
      const context = await browser.newContext({ viewport: { width, height: width > 900 ? 1000 : 844 } }), page = await context.newPage();
      page.on('pageerror', error => { status.errors.push(error.message); console.error('Application error:',error.message); });
      const calls = [];
      const terms = { id: 'terms-2', version: 2, status: 'published', minimum_amount: 25000, maximum_amount: 250000, minimum_term_months: 24, maximum_term_months: 24, pricing_basis: 'file_specific', minimum_pricing: 16, maximum_pricing: 24, source_reference: 'Synthetic approved terms', effective_date: '2026-12-04', qc_fee_default_percent: 0, qc_fee_cap_percent: 0, disclosures: [], analysis_config: { amortization: 'level_payment', pricing_mode: 'fixed', sizing_method: 'dscr', earnings_basis: 'reported_profit', minimum_dscr: 1.1, policy_source: 'Synthetic approved calculation', fee_treatment: 'none' } };
      const readiness = { status: 'partial', criteria_version: 1, terms_version: 2, capabilities: { screening: true, capacity: false, payment: false, future_planning: false }, issues: [{ code: 'payment_model', target: 'Blueprint calculation', capability: 'capacity', message: 'Supported note-interest pricing is required.' }] };
      const item = { id: 'program-1', program_key: 'synthetic_bank', name: 'Synthetic Bank Product', public_slug: 'synthetic-bank', short_description: 'Synthetic program for isolated checks', display_order: 1, status: 'active', aliases: [], scopes: [{ vertical: 'main_street', scope_key: 'default', intake_variants: [], intent_keys: [], industry_keys: [], naics_prefixes: [], required_fact_keys: [], excluded_naics_prefixes: [] }], published_version: { playbook_id: 'criteria-1', version: 1, status: 'published', rules: { fit: { field: 'vertical', op: 'eq', value: 'main_street' } }, requirements: [], published_at: '2026-12-04' }, draft_versions: [], published_commercial_terms: terms, draft_commercial_terms: [{ ...terms, id: 'old-draft', version: 1, status: 'draft', minimum_amount: 1 }], blueprint_readiness: readiness };
      let rows = [item, { ...item, id: 'program-2', program_key: 'synthetic_other', name: 'Synthetic Other Product' }];
      const playbookTarget = '/settings?section=connections#public-playbook';
      const publicChecks = [
        { key: 'mobile_playbook', name: 'Public mobile Playbook', status: 'warn', detail: 'Activation is off.', target: playbookTarget },
        { key: 'mobile_bot_check', name: 'Playbook bot protection', status: 'fail', detail: 'Configure the Turnstile keys.', target: playbookTarget },
        { key: 'mobile_plaid_redirect', name: 'Playbook Plaid return URL', status: 'ok', detail: 'The return URL is configured.', target: playbookTarget },
      ];
      let health = { overall: 'fail', note: 'Synthetic configuration', checks: [
        { key: 'private_storage', name: 'Private evidence storage', status: 'ok', detail: 'Storage is configured.', target: '/settings?section=client_access' },
        ...publicChecks,
      ] };
      await context.route('**/*', async route => {
        const request = route.request(), url = new URL(request.url()), method = request.method();
        assert.equal(url.origin, ORIGIN, 'All requests must remain inside intercepted synthetic origin');
        const send = data => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(data) });
        if (url.pathname === '/app.js') return route.fulfill({ contentType: 'application/javascript', body: script });
        if (url.pathname === '/app.css') return route.fulfill({ contentType: 'text/css', body: Buffer.concat([globals, extras, css]) });
        if (url.pathname === '/settings') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><head><link rel="stylesheet" href="/app.css"></head><body><div id="root"></div><script src="/app.js"></script></body></html>' });
        if (url.pathname === '/api/v1/admin/funding-programs' && method === 'GET') return send(rows);
        if (url.pathname.endsWith('/blueprint-health')) return send(health);
        if (method === 'GET') return send([]);
        const body = request.postDataJSON(); calls.push({ path: url.pathname, body });
        if (url.pathname === '/api/v1/admin/funding-programs/synthetic_bank' && method === 'PATCH') {
          assert.deepEqual(Object.keys(body).sort(), ['confirmed', 'new_loan_ucc', 'reason'], 'UCC updates leave routing and eligibility unchanged');
          rows = rows.map(row => row.program_key === 'synthetic_bank' ? { ...row, new_loan_ucc: body.new_loan_ucc } : row);
          return send(rows);
        }
        if (url.pathname === '/api/v1/admin/funding-programs' && method === 'POST') {
          assert.equal(body.program_key, 'synthetic_ucc');
          rows = [...rows, { ...item, ...body, id: 'program-3', published_version: null, published_commercial_terms: null, draft_commercial_terms: [] }];
          return send(rows);
        }
        if (url.pathname.endsWith('/synthetic_other/retire')) {
          rows = JSON.parse(JSON.stringify(rows.map(row => row.program_key === 'synthetic_other' ? { ...row, status: 'retired' } : row)));
          return send(rows);
        }
        assert.ok(url.pathname.includes('/commercial-terms'), 'No unexpected mutation is permitted');
        if (url.pathname.endsWith('/commercial-terms')) {
          const draft = { ...terms, ...body, id: 'terms-3', version: 3, status: 'draft' };
          rows = rows.map(row => row.program_key === item.program_key ? { ...row, draft_commercial_terms: [draft] } : row);
          return send(rows);
        }
        assert.ok(url.pathname.endsWith('/terms-3/publish'));
        rows = rows.map(row => row.program_key === item.program_key ? { ...row, published_commercial_terms: { ...row.draft_commercial_terms[0], status: 'published' }, draft_commercial_terms: [], blueprint_readiness: { ...readiness, status: 'ready', terms_version: 3, capabilities: { screening: true, capacity: true, payment: true, future_planning: true }, issues: [] } } : row);
        return send(rows);
      });
      await page.goto(ORIGIN + '/settings?section=funding_programs&program=synthetic_bank&program_tab=blueprint');
      const tabs = page.getByRole('tablist', { name: 'Selected program settings' });
      await expect(tabs.getByRole('tab', { name: 'Blueprint analysis' })).toHaveAttribute('aria-selected', 'true');
      await expect(page.getByLabel('Minimum gross financing ($)', { exact: true })).toHaveValue('25000');
      await expect(page.getByText('File-specific pricing cannot produce', { exact: false })).toBeVisible();
      await tabs.getByRole('tab', { name: 'Overview' }).click();
      await expect(page.getByRole('tabpanel', { name: 'Overview' })).toBeVisible();
      await expect(page.getByLabel('Program name', { exact: true })).toBeVisible();
      await tabs.getByRole('tab', { name: 'Blueprint analysis' }).click();
      await page.getByLabel('Published pricing basis', { exact: true }).selectOption('interest_rate');
      await page.getByRole('checkbox', { name: 'Count earnings and debt coverage', exact: true }).uncheck();
      await page.getByRole('checkbox', { name: 'Count revenue or bank deposits', exact: true }).check();
      await page.getByLabel('Revenue / deposit base', { exact: true }).selectOption('bank_deposits');
      await page.getByLabel('Approved annual-base multiplier', { exact: true }).fill('0.40');
      await page.getByLabel('Existing balance treatment', { exact: true }).selectOption('none');
      await page.getByLabel('Completed bank months to analyze', { exact: true }).fill('3');
      assert.equal(await page.getByLabel('Required debt coverage ratio', { exact: true }).count(), 0, 'Unticked earnings does not request tax sizing fields');
      await page.getByRole('checkbox', { name: 'Count negative-balance days', exact: true }).check();
      await page.getByLabel('Maximum negative-balance days', { exact: true }).fill('0');
      await page.getByRole('button', { name: 'About Maximum negative-balance days', exact: true }).focus();
      await expect(page.getByRole('tooltip')).toContainText('Example only');
      await page.keyboard.press('Escape');
      assert.equal(await page.getByRole('tooltip').count(), 0);
      await tabs.getByRole('tab', { name: 'Availability' }).click();
      await tabs.getByRole('tab', { name: 'Blueprint analysis' }).click();
      await expect(page.getByLabel('Maximum negative-balance days', { exact: true })).toHaveValue('0');
      await page.getByRole('button', { name: 'Retire Synthetic Other Product', exact: true }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Retire program', exact: true }).click();
      await expect(page.getByLabel('Maximum negative-balance days', { exact: true })).toHaveValue('0');
      await expect(page.getByRole('button', { name: 'Save calculation draft', exact: true })).toBeEnabled();
      await page.getByRole('button', { name: 'Save calculation draft', exact: true }).click();
      await expect(page.getByRole('status').filter({hasText:'Calculation draft saved'})).toBeVisible();
      assert.equal(calls.length, 2);
      assert.equal(calls[1].body.analysis_config.sizing_method, 'revenue_percentage');
      assert.equal(calls[1].body.analysis_config.revenue_basis, 'bank_deposits');
      assert.deepEqual(calls[1].body.analysis_config.bank_checks, [{ metric: 'negative_balance_days', minimum: null, maximum: 0 }]);
      await expect(page.getByRole('tabpanel', { name: 'Blueprint analysis', exact: true }).getByText('Blueprint partial', { exact: true })).toBeVisible();
      await page.getByRole('button', { name: 'Publish saved calculation', exact: true }).click();
      await expect(page.getByRole('tabpanel', { name: 'Blueprint analysis', exact: true }).getByText('Blueprint ready', { exact: true })).toBeVisible();
      assert.equal(calls.length, 3);
      await page.getByRole('checkbox', { name: 'Count negative-balance days', exact: true }).uncheck();
      await page.getByRole('button', { name: 'Discard calculation edits', exact: true }).click();
      await expect(page.getByRole('checkbox', { name: 'Count negative-balance days', exact: true })).toBeChecked();
      assert.equal(await page.locator('[role="tabpanel"]:visible').count(), 1);
      await page.screenshot({ path: path.join(out, `blueprint-${width}.png`), fullPage: true });
      const overflow = await page.evaluate(() => ({scroll:document.documentElement.scrollWidth,width:innerWidth,items:[...document.querySelectorAll('body *')].filter(e=>e.offsetParent&&e.getBoundingClientRect().right>innerWidth+1).slice(0,12).map(e=>({tag:e.tagName,cls:e.className,width:e.getBoundingClientRect().width,right:e.getBoundingClientRect().right}))}));
      if(overflow.scroll>overflow.width+1)console.log(JSON.stringify(overflow));
      assert.ok(overflow.scroll<=overflow.width+1);
      await page.getByRole('group', {name:'Edit funding program',exact:true}).evaluate(element=>window.scrollTo(0,element.getBoundingClientRect().top+scrollY));
      await page.screenshot({path:path.join(out,`viewport-${width}.png`)});
      for(const label of ['Overview','Availability','Eligibility & documents','Blueprint analysis','Review & publish']) {
        await tabs.getByRole('tab',{name:label,exact:true}).click();
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,`${label} must fit the viewport`);
      }
      await tabs.getByRole('tab', { name: 'Overview' }).click();
      await page.getByLabel('Program name', { exact: true }).fill('');
      await tabs.getByRole('tab', { name: 'Review & publish' }).click();
      await page.getByRole('button', { name: 'Save changes', exact: true }).click();
      await expect(tabs.getByRole('tab', { name: 'Overview' })).toHaveAttribute('aria-selected', 'true');
      await expect(page.getByLabel('Program name', { exact: true })).toBeFocused();
      assert.equal(calls.length, 3, 'Invalid program edits do not submit a mutation');
      await page.getByLabel('Program name', { exact: true }).fill('Synthetic Bank Product');
      await tabs.getByRole('tab', { name: 'Overview' }).focus();
      await page.keyboard.press('End');
      await expect(tabs.getByRole('tab', { name: 'Review & publish' })).toBeFocused();
      await page.keyboard.press('Home');
      await expect(tabs.getByRole('tab', { name: 'Overview' })).toBeFocused();
      const filing = page.getByLabel('UCC filing for new loans', { exact: true });
      await expect(filing).toHaveValue('');
      for (const [option, expected] of [['yes', true], ['no', false], ['', null]]) {
        await filing.selectOption(option);
        await page.getByRole('button', { name: 'Save changes', exact: true }).click();
        await expect.poll(() => rows[0].new_loan_ucc).toBe(expected);
        await page.reload();
        await expect(filing).toHaveValue(option);
      }
      await page.getByRole('button', { name: 'New program', exact: true }).click();
      const drawer = page.getByRole('dialog', { name: 'New funding program' });
      await drawer.getByPlaceholder('10-Year Term Loan', { exact: true }).fill('Synthetic UCC');
      await drawer.getByRole('checkbox', { name: 'Main Street businesses' }).check();
      await drawer.getByPlaceholder('Onboarding the lender', { exact: false }).fill('Testing a planned UCC filing');
      const preference = drawer.getByLabel('UCC filing for new loans', { exact: true });
      await expect(preference).toHaveValue('');
      await preference.selectOption('yes');
      await drawer.getByRole('button', { name: 'Create program' }).click();
      await expect(drawer).toBeHidden();
      assert.equal(calls.at(-1).body.new_loan_ucc, true);
      await expect(filing).toHaveValue('yes');
      await page.locator('summary').filter({hasText: 'Blueprint configuration'}).click();
      await expect(page.getByText('Configure the Turnstile keys.')).toBeVisible();
      await expect(page.getByText('Storage is configured.')).toBeVisible();
      await page.getByRole('link', {name: 'Public Playbook activation settings'}).click();
      const activation = page.locator('#public-playbook');
      await expect(activation.locator('summary')).toContainText('Setup required');
      await expect(activation.getByText('Activation is off.')).toBeVisible();
      await expect(activation.getByText('The return URL is configured.')).toBeVisible();
      await expect(page.getByText('Storage is configured.')).toHaveCount(0);
      health = { ...health, overall: 'warn', checks: publicChecks.map(check => ({ ...check, status: 'ok' })) };
      await activation.getByRole('button', {name: 'Refresh checks'}).click();
      await expect(activation.locator('summary')).toContainText('Ready');
      health = { ...health, overall: 'ok', checks: [] };
      await activation.getByRole('button', {name: 'Refresh checks'}).click();
      await expect(activation.locator('summary')).toContainText('Check unavailable');
      status.checks.push({ width, ucc_create_edit_clear: true, tabs: 'passed', public_activation_readiness: true, preserved_edits: true, unrelated_catalog_refresh_preserves_edits: true, bank_only: true, tooltips: true, selected_checks_payload: true, save_vs_publish: true, validation_tab_jump: true, keyboard: true, overflow: false, backend_requests: 'synthetic only' });
      await context.close();
    }
    assert.equal(status.errors.length, 0, status.errors.join('\n'));
  } finally { await browser.close(); }
  await fs.writeFile(path.join(out, 'results.json'), JSON.stringify(status, null, 2));
  console.log(JSON.stringify(status, null, 2));
})().catch(error => { console.error(error); process.exitCode = 1; });
