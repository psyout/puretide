import Database from 'better-sqlite3';

type SqlValue = string | number | bigint | Buffer | null;

class SqliteStatement {
	private iterator: Iterator<Record<string, SqlValue>> | null = null;
	private current: Record<string, SqlValue> | null = null;
	private params: SqlValue[] = [];

	constructor(private readonly statement: Database.Statement) {}

	bind(params: SqlValue[]): void {
		this.params = params;
	}

	step(): boolean {
		this.iterator ??= this.statement.iterate(...this.params) as Iterator<Record<string, SqlValue>>;
		const next = this.iterator.next();
		this.current = next.done ? null : next.value;
		return !next.done;
	}

	getAsObject(): Record<string, SqlValue> {
		return this.current ?? {};
	}

	free(): void {
		this.iterator?.return?.();
		this.iterator = null;
	}
}

// Keep the existing ordersDb query interface while SQLite writes directly to
// the durable database file. This also lets existing SQLite files open in place.
export class OrdersSqliteDatabase {
	private readonly native: Database.Database;

	constructor(filePath: string) {
		this.native = new Database(filePath, { timeout: 5000 });
		this.native.pragma('busy_timeout = 5000');
	}

	run(sql: string, params?: SqlValue[]): void {
		if (params) this.native.prepare(sql).run(...params);
		else this.native.exec(sql);
	}

	exec(sql: string): Array<{ columns: string[]; values: SqlValue[][] }> {
		const statement = this.native.prepare(sql);
		const columns = statement.columns().map((column) => column.name);
		const values = statement.raw().all() as SqlValue[][];
		return values.length ? [{ columns, values }] : [];
	}

	prepare(sql: string): SqliteStatement {
		return new SqliteStatement(this.native.prepare(sql));
	}
}
