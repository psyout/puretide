import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { OrdersSqliteDatabase } from '../lib/sqliteCompat';

test('order database writes are visible to another connection without exporting the file', () => {
	const directory = mkdtempSync(path.join(tmpdir(), 'puretide-sqlite-'));
	try {
		const file = path.join(directory, 'orders.sqlite');
		const writer = new OrdersSqliteDatabase(file);
		writer.run('CREATE TABLE orders (id TEXT PRIMARY KEY, status TEXT NOT NULL)');
		writer.run('INSERT INTO orders (id, status) VALUES (?, ?)', ['order-1', 'pending']);

		const reader = new OrdersSqliteDatabase(file);
		const result = reader.exec('SELECT id, status FROM orders');
		assert.deepEqual(result[0]?.values, [['order-1', 'pending']]);
		assert.equal(readFileSync(file).subarray(0, 16).toString(), 'SQLite format 3\0');
	} finally {
		rmSync(directory, { recursive: true, force: true });
	}
});
