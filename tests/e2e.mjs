// 端到端测试：自带静态服务器 + 无头浏览器（Edge / Chrome），全流程走一遍。
// 运行：npm run e2e
// 可选环境变量：BROWSER_PATH 指定浏览器可执行文件；E2E_HEADFUL=1 显示浏览器窗口。
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const SHOTS = path.join(HERE, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });

const require = createRequire(import.meta.url);
function loadPlaywright() {
  const candidates = [
    process.env.PLAYWRIGHT_CORE,
    'playwright-core',
    'playwright',
    path.join(ROOT, '..', 'tests', 'node_modules', 'playwright-core'),
    path.join(ROOT, '..', 'tests', 'node_modules', 'playwright'),
  ].filter(Boolean);
  for (const c of candidates) {
    try { return require(c); } catch { /* try next */ }
  }
  console.error('找不到 playwright-core，请先在项目内执行：npm i -D playwright-core（或 playwright）');
  process.exit(2);
}
function findBrowser() {
  if (process.env.BROWSER_PATH) return process.env.BROWSER_PATH;
  const list = [
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ];
  for (const p of list) if (fs.existsSync(p)) return p;
  console.error('找不到 Edge / Chrome，可用环境变量 BROWSER_PATH 指定浏览器路径');
  process.exit(2);
}

const PORT = Number(process.env.E2E_PORT || 5199);
const BASE = `http://127.0.0.1:${PORT}/index.html`;

let pass = 0;
const failures = [];
function check(ok, label, extra = '') {
  if (ok) { pass++; console.log(`OK    ${label}${extra ? '  ' + extra : ''}`); }
  else { failures.push(label); console.log(`FAIL  ${label}${extra ? '  ' + extra : ''}`); }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitServer(url, tries = 40) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url);
      if (r.ok) return true;
    } catch { /* not ready */ }
    await sleep(150);
  }
  return false;
}

const server = spawn(process.execPath, [path.join(ROOT, 'tools', 'serve.mjs'), String(PORT)], {
  cwd: ROOT, stdio: 'ignore',
});
let browser;
try {
  if (!(await waitServer(BASE))) throw new Error('静态服务器启动失败');
  const { chromium } = loadPlaywright();
  browser = await chromium.launch({ executablePath: findBrowser(), headless: !process.env.E2E_HEADFUL });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  page.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));

  const vis = (id) => page.evaluate((i) => !document.getElementById(i).classList.contains('hidden'), id);
  const shot = (name, fullPage = false) => page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage });
  const bankAnswer = (stem) => page.evaluate((s) => {
    const q = (window.__BANK__ || []).find((x) => x.q === s);
    return q ? q.a : -1;
  }, stem);

  // ---------- 1. 首页 ----------
  await page.goto(BASE, { waitUntil: 'load' });
  await page.waitForTimeout(250);
  const statsText = (await page.locator('#heroStats').innerText()).replace(/\s+/g, ' ');
  check((await page.locator('#heroStats .hstat').count()) === 4, '首页显示 4 项统计');
  check(/16/.test(statsText) && /6999/.test(statsText), '首页统计含 16 册与 6999 题', statsText);
  check((await page.locator('#homeBooks .hb-row').count()) === 16, '首页书册列表 16 行');
  await shot('01-home');

  // ---------- 2. 单人闯关：前 2 题故意答错，其余答对 ----------
  await page.click('#btn-mode-solo');
  await page.waitForTimeout(150);
  check(await vis('view-setup'), '进入单人设置页');
  await page.click('#btn-books-none');
  await page.waitForTimeout(80);
  await page.click('#setupSubjects [data-subject="历史"]');
  await page.waitForTimeout(80);
  const hisCards = await page.locator('#setupBooks .book-card:visible').count();
  check(hisCards === 6, '学科筛选「历史」后显示 6 册', `实际 ${hisCards}`);
  await page.locator('#setupBooks .book-card:visible').first().click();
  await page.waitForTimeout(100);
  const poolText = (await page.locator('#setupPool').innerText()).replace(/\s+/g, ' ');
  check(!/NaN/.test(poolText) && /已选 \d+ 道可抽/.test(poolText), '设置页题池文案正常（无 NaN）', poolText);
  await page.click('#setupCounts .seg-btn[data-count="10"]');
  await shot('02-setup');
  await page.click('#btn-start');
  await page.waitForTimeout(200);
  check(await vis('view-solo'), '进入答题页');
  check(/^1 \/ 10$/.test((await page.locator('#soloProg').innerText()).trim()), '进度显示 1 / 10');

  for (let i = 0; i < 10; i++) {
    const stem = (await page.locator('#soloQ').innerText()).trim();
    const a = await bankAnswer(stem);
    const pick = i < 2 ? (a + 1) % 4 : a;
    await page.locator(`#soloOptions .opt[data-i="${pick}"]`).click();
    await page.waitForTimeout(40);
    if (i === 0) {
      const box = (await page.locator('#soloAnswer').innerText()).replace(/\s+/g, ' ');
      check(/答错了/.test(box) && /考点：/.test(box), '答错后显示正确答案与解析', box.slice(0, 70));
      await shot('03-solo-answered', true);
    }
    await page.click('#soloNext');
    await page.waitForTimeout(40);
  }
  await page.waitForTimeout(250);
  check(await vis('view-result'), '10 题答完进入结算页');
  const sum1 = (await page.locator('#resultSummary').innerText()).replace(/\s+/g, ' ');
  check(/80%/.test(sum1) && /8/.test(sum1), '结算正确率 80%（8/10）', sum1.slice(0, 90));
  check((await page.locator('#resultUnits').innerText()).trim().length > 0, '结算含单元掌握分析');
  await shot('04-result-solo');

  // ---------- 3. 错题本：2 道错题，重练全对后清空 ----------
  await page.click('#btn-result-home');
  await page.click('#btn-open-wrong');
  await page.waitForTimeout(150);
  check(await vis('view-wrong'), '进入错题本');
  const wrongN = await page.locator('.wq').count();
  check(wrongN === 2, '错题本收录 2 道错题', `实际 ${wrongN}`);
  await shot('05-wrong');
  await page.click('#btn-wrong-retry');
  await page.waitForTimeout(200);
  check(await vis('view-solo'), '错题重练进入答题页');
  for (let i = 0; i < 2; i++) {
    const stem = (await page.locator('#soloQ').innerText()).trim();
    const a = await bankAnswer(stem);
    await page.locator(`#soloOptions .opt[data-i="${a}"]`).click();
    await page.waitForTimeout(40);
    await page.click('#soloNext');
    await page.waitForTimeout(40);
  }
  await page.waitForTimeout(250);
  const left = await page.evaluate(() => window.PK.wrong.count());
  check(left === 0, '错题重练答对后自动移出错题本', `剩余 ${left}`);

  // ---------- 4. 双人同屏 PK ----------
  await page.click('#btn-result-home');
  await page.click('#btn-mode-pk');
  await page.waitForTimeout(150);
  await page.fill('#pkNameA', '小明');
  await page.fill('#pkNameB', '小红');
  if ((await page.locator('#setupBooks .book-card.on, #setupBooks .book-card.part').count()) === 0) {
    await page.locator('#setupBooks .book-card').first().click();
  }
  await page.click('#setupCounts .seg-btn[data-count="10"]');
  await page.click('#btn-start');
  await page.waitForTimeout(250);
  check(await vis('view-pk') && (await page.locator('.pk-panel').count()) === 2, '进入 PK 双人对战（两个面板）');
  for (let i = 0; i < 10; i++) {
    for (const seat of [0, 1]) {
      const panel = page.locator('#pkPanel' + seat);
      const stem = (await panel.locator('.q-text').innerText()).trim();
      const a = await bankAnswer(stem);
      // 玩家 0 全部答对；玩家 1 只答对奇数题，制造分差
      const pick = seat === 0 ? a : (i % 2 === 0 ? (a + 1) % 4 : a);
      await panel.locator(`.opt[data-i="${pick}"]`).click();
      await page.waitForTimeout(30);
      if (i === 0 && seat === 0) await shot('06-pk-answered', true);
      await panel.locator('.pk-next').click();
      await page.waitForTimeout(40);
    }
  }
  await page.waitForTimeout(900);
  check(await vis('view-result'), 'PK 双方完成后自动结算');
  const hero2 = (await page.locator('#resultHero').innerText()).replace(/\s+/g, ' ');
  check(/小明/.test(hero2) && /获胜/.test(hero2), 'PK 结算判定小明获胜', hero2.slice(0, 60));
  await shot('07-result-pk');

  // ---------- 5. 知识清单：搜索、展开、一键练单元 ----------
  await page.click('#btn-result-home');
  await page.click('#btn-open-bank');
  await page.waitForTimeout(200);
  check((await page.locator('.bk-unit').count()) === 80, '知识清单列出全部 80 个单元');
  await page.fill('#bankSearch', '季风');
  await page.waitForTimeout(350);
  const hit = await page.locator('.bk-unit').count();
  const marks = await page.locator('#bankList mark').count();
  check(hit > 0 && hit < 80 && marks > 0, '搜索「季风」命中单元并高亮关键词', `单元 ${hit} / 高亮 ${marks}`);
  await shot('08-bank-search', true);
  await page.fill('#bankSearch', '');
  await page.waitForTimeout(300);
  await page.locator('.bk-head').first().click();
  await page.waitForTimeout(120);
  const pts = await page.locator('.bk-unit.open .bk-points li').count();
  check(pts >= 5, '展开单元后显示核心知识点', `${pts} 条`);
  await page.locator('.bk-unit.open [data-practice]').first().click();
  await page.waitForTimeout(200);
  check(await vis('view-solo'), '「练这个单元」一键进入单人练习');
  await page.click('#soloQuit');
  await page.waitForTimeout(150);
  if (await vis('modal')) { await page.click('#modalOk'); await page.waitForTimeout(150); }

  // ---------- 6. 手机竖屏：PK 面板上下排列、首页统计不溢出 ----------
  const mobile = await browser.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 1 });
  const mp = await mobile.newPage();
  mp.on('console', (m) => { if (m.type() === 'error') errs.push('CONSOLE(mobile) ' + m.text()); });
  mp.on('pageerror', (e) => errs.push('PAGEERROR(mobile) ' + e.message));
  await mp.goto(BASE, { waitUntil: 'load' });
  await mp.waitForTimeout(250);
  const overflow = await mp.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  check(!overflow, '手机 390px 宽度下首页无横向溢出');
  await mp.screenshot({ path: path.join(SHOTS, '09-mobile-home.png'), fullPage: true });
  await mp.click('#btn-mode-pk');
  await mp.waitForTimeout(150);
  if ((await mp.locator('#setupBooks .book-card.on, #setupBooks .book-card.part').count()) === 0) {
    await mp.locator('#setupBooks .book-card').first().click();
  }
  await mp.click('#btn-start');
  await mp.waitForTimeout(250);
  const box0 = await mp.locator('#pkPanel0').boundingBox();
  const box1 = await mp.locator('#pkPanel1').boundingBox();
  check(!!box0 && !!box1 && box1.y > box0.y + box0.height - 5, '手机竖屏 PK 两个面板上下排列');
  await mp.screenshot({ path: path.join(SHOTS, '10-mobile-pk.png'), fullPage: true });
  await mobile.close();

  // ---------- 7. 直接双击打开（file:// 协议，无需服务器） ----------
  const filePage = await ctx.newPage();
  filePage.on('console', (m) => { if (m.type() === 'error') errs.push('CONSOLE(file) ' + m.text()); });
  filePage.on('pageerror', (e) => errs.push('PAGEERROR(file) ' + e.message));
  await filePage.goto(pathToFileURL(path.join(ROOT, 'index.html')).href, { waitUntil: 'load' });
  await filePage.waitForTimeout(300);
  const fileStats = (await filePage.locator('#heroStats').innerText()).replace(/\s+/g, ' ');
  check(/16/.test(fileStats) && /6999/.test(fileStats), 'file:// 直接打开可用（数据已内联）', fileStats.slice(0, 60));
  await filePage.close();

  check(errs.length === 0, '浏览器控制台无报错', errs.slice(0, 3).join(' | '));

  console.log(`\n通过 ${pass} 项，失败 ${failures.length} 项`);
  if (failures.length) { console.log('失败项：' + failures.join('；')); process.exitCode = 1; }
} catch (e) {
  console.error('E2E 异常：', e.message);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
