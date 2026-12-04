// Prints a shields.io "endpoint" badge document for a line-coverage percentage.
// Usage: node scripts/coverage-badge.mjs 87.4 > site/badges/coverage.json
const pct = Number(process.argv[2]);
if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
  console.error('usage: coverage-badge.mjs <percentage between 0 and 100>');
  process.exit(1);
}
const color =
  pct >= 90 ? 'brightgreen' : pct >= 80 ? 'green' : pct >= 70 ? 'yellowgreen' : pct >= 60 ? 'yellow' : 'orange';
process.stdout.write(
  `${JSON.stringify({ schemaVersion: 1, label: 'coverage', message: `${pct.toFixed(1)}%`, color })}\n`,
);
