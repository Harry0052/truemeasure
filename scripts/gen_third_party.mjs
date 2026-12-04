// Regenerates the npm part of THIRD_PARTY_NOTICES.md from demo/package.json and the installed
// packages (run `npm ci` in demo/ first): node scripts/gen_third_party.mjs > THIRD_PARTY_NOTICES.md
import { readFileSync } from 'node:fs';
const pkg = JSON.parse(readFileSync('demo/package.json', 'utf8'));
const rows = [];
for (const [kind, deps] of [['runtime (bundled into the demo)', pkg.dependencies], ['development only', pkg.devDependencies]]) {
  for (const name of Object.keys(deps ?? {}).sort()) {
    const meta = JSON.parse(readFileSync(`demo/node_modules/${name}/package.json`, 'utf8'));
    rows.push(`| ${name} | ${meta.version} | ${typeof meta.license === 'string' ? meta.license : JSON.stringify(meta.license)} | ${kind} |`);
  }
}
const head = readFileSync('scripts/third_party_head.md', 'utf8');
process.stdout.write(`${head}\n## Demo (npm, direct dependencies, from demo/package-lock.json)\n\n| Package | Version | License | Role |\n| --- | --- | --- | --- |\n${rows.join('\n')}\n`);
