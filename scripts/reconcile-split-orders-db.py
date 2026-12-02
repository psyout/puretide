#!/usr/bin/env python3
"""Merge orders written to the standalone database into the persistent VPS database.

Run with PM2 stopped. Defaults to a read-only preview; --apply makes a backup
and performs the merge in one SQLite transaction.
"""

import argparse
import datetime as dt
import json
import pathlib
import shutil
import sqlite3


def connect(path: pathlib.Path, writable: bool) -> sqlite3.Connection:
    mode = "rw" if writable else "ro"
    connection = sqlite3.connect(f"file:{path}?mode={mode}", uri=True)
    connection.row_factory = sqlite3.Row
    return connection


def table_names(connection: sqlite3.Connection) -> set:
    return {row[0] for row in connection.execute("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")}


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("canonical", type=pathlib.Path)
    parser.add_argument("runtime", type=pathlib.Path)
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    if args.canonical.resolve() == args.runtime.resolve():
        raise SystemExit("The two database paths must differ")
    if not args.canonical.is_file() or not args.runtime.is_file():
        raise SystemExit("Both databases must already exist")

    canonical = connect(args.canonical, args.apply)
    runtime = connect(args.runtime, False)
    try:
        canonical_tables = table_names(canonical)
        runtime_tables = table_names(runtime)
        if "orders" not in canonical_tables or "orders" not in runtime_tables:
            raise SystemExit("Both databases must contain orders")
        canonical_orders = {row["order_number"]: row for row in canonical.execute("SELECT * FROM orders")}
        runtime_orders = {row["order_number"]: row for row in runtime.execute("SELECT * FROM orders")}
        missing_orders = sorted(set(runtime_orders) - set(canonical_orders))
        overlaps = sorted(set(runtime_orders) & set(canonical_orders))
        shipping_updates = []
        for number in overlaps:
            current = json.loads(canonical_orders[number]["order_json"])
            other = json.loads(runtime_orders[number]["order_json"])
            if other.get("trackingEmailSentAt") and not current.get("trackingEmailSentAt"):
                shipping_updates.append(number)

        preview = {
            "canonical_orders": len(canonical_orders),
            "runtime_orders": len(runtime_orders),
            "orders_to_insert": missing_orders,
            "shipping_state_to_merge": shipping_updates,
            "shared_tables": sorted(canonical_tables & runtime_tables),
            "mode": "apply" if args.apply else "preview",
        }
        print(json.dumps(preview))
        if not args.apply:
            return

        stamp = dt.datetime.now(dt.timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        backup_path = args.canonical.with_name(f"{args.canonical.name}.before-reconcile-{stamp}")
        shutil.copy2(str(args.canonical), str(backup_path))

        canonical.execute("BEGIN IMMEDIATE")
        try:
            for table in sorted(canonical_tables & runtime_tables):
                target_columns = [row[1] for row in canonical.execute(f'PRAGMA table_info("{table}")')]
                source_columns = {row[1] for row in runtime.execute(f'PRAGMA table_info("{table}")')}
                columns = [column for column in target_columns if column in source_columns]
                if not columns:
                    continue
                placeholders = ", ".join("?" for _ in columns)
                quoted = ", ".join(f'"{column}"' for column in columns)
                for row in runtime.execute(f'SELECT {quoted} FROM "{table}"'):
                    canonical.execute(f'INSERT OR IGNORE INTO "{table}" ({quoted}) VALUES ({placeholders})', tuple(row))

            for number in shipping_updates:
                current = json.loads(canonical_orders[number]["order_json"])
                other = json.loads(runtime_orders[number]["order_json"])
                for key, value in other.items():
                    if key.startswith("trackingEmailSent") and value is not None:
                        current[key] = value
                current["trackingEmailSendStartedAt"] = None
                canonical.execute(
                    "UPDATE orders SET order_json = ?, updated_at = ? WHERE order_number = ?",
                    (json.dumps(current), dt.datetime.now(dt.timezone.utc).isoformat(), number),
                )

            canonical.commit()
        except Exception:
            canonical.rollback()
            raise
        count = canonical.execute("SELECT COUNT(*) FROM orders").fetchone()[0]
        print(json.dumps({"backup": str(backup_path), "merged_order_count": count}))
    finally:
        canonical.close()
        runtime.close()


if __name__ == "__main__":
    main()
