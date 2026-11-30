import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

const testFiles = readdirSync('tests', { recursive: true, withFileTypes: true })
	.filter((entry) => entry.isFile() && entry.name.endsWith('.test.ts'))
	.map((entry) => join('tests', entry.parentPath.slice(join(process.cwd(), 'tests').length + 1), entry.name))
	.sort();

if (testFiles.length === 0) {
	console.error('No test files matched tests/**/*.test.ts');
	process.exit(1);
}

const result = spawnSync(
	process.execPath,
	['--import', 'tsx', '--test', ...testFiles],
	{ stdio: 'inherit' },
);

if (result.error) {
	throw result.error;
}

process.exit(result.status ?? 1);
