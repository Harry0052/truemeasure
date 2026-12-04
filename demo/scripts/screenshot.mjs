// Regenerates the README screenshot from the built site: `npm run build && npm run screenshot`.
// Set BASE_URL to capture the deployed site instead of the local build.
import { chromium } from '@playwright/test';
import { preview } from 'vite';

const out = process.argv[2] ?? '../docs/assets/demo.png';
const server = process.env.BASE_URL ? null : await preview();
const url = process.env.BASE_URL ?? server.resolvedUrls.local[0];

const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 1900 },
    deviceScaleFactor: 2,
    colorScheme: 'light',
  });
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForSelector('body[data-ready=true]');
  await page.waitForTimeout(500);
  await page.screenshot({ path: out, fullPage: false });
  console.log(`wrote ${out} from ${url}`);
} finally {
  await browser.close();
  await server?.close();
}
