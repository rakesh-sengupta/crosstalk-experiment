// Runs one session automatically with simulated responses (index.html?test=1) and saves the CSV.
// Usage: node tests/run_test.js <session 1|2> [rating]     (needs: npm i playwright)
const path = require('path');
const { chromium } = require('playwright');
(async () => {
  const session = process.argv[2] || '1';
  const rating = process.argv[3] ? `&rating=${process.argv[3]}` : '';
  const url = 'file://' + path.resolve(__dirname, '../experiment/index.html') + '?test=1' + rating;
  const browser = await chromium.launch();
  const page = await browser.newPage({ acceptDownloads: true, viewport: { width: 1600, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(url);
  await page.selectOption('select[name=session]', session);
  const dl = page.waitForEvent('download', { timeout: 240000 });
  await page.click('#jspsych-survey-html-form-next');
  const file = await dl;
  const out = path.resolve(__dirname, file.suggestedFilename());
  await file.saveAs(out);
  console.log('saved', out);
  console.log('page errors:', errors.length ? errors.join('\n') : 'none');
  await browser.close();
})();
