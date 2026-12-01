import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

test('order writes persist to the SQLite file and survive database reinitialization', async () => {
	const directory = mkdtempSync(path.join(tmpdir(), 'puretide-sqlite-'));
	const file = path.join(directory, 'orders.sqlite');
	process.env.ORDERS_DB_PATH = file;
	try {
		const { upsertOrderInDb, getOrderByOrderNumberFromDb } = await import('../lib/ordersDb');
		await upsertOrderInDb({ id: 'order-persist-test', orderNumber: 'PERSIST-TEST', createdAt: new Date().toISOString(), paymentStatus: 'pending' });
		assert.equal(readFileSync(file).subarray(0, 16).toString(), 'SQLite format 3\0');

		globalThis.__ordersDb = undefined;
		globalThis.__ordersDbInit = undefined;
		const persisted = await getOrderByOrderNumberFromDb('PERSIST-TEST');
		assert.equal(persisted?.id, 'order-persist-test');
	} finally {
		delete process.env.ORDERS_DB_PATH;
		globalThis.__ordersDb = undefined;
		globalThis.__ordersDbInit = undefined;
		rmSync(directory, { recursive: true, force: true });
	}
});
