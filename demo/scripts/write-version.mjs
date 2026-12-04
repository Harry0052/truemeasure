// Stamps the built site with the commit it was built from. CI compares this with GITHUB_SHA
// to know when the live site is serving the new build.
import { execSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2] ?? 'dist';
const commit = process.env.GITHUB_SHA ?? execSync('git rev-parse HEAD', { encoding: 'utf8' }).trim();
writeFileSync(join(dir, 'version.json'), `${JSON.stringify({ commit, builtAt: new Date().toISOString() })}\n`);
console.log(`version.json: ${commit}`);
