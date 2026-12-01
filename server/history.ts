import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { ProviderUsage } from "./types.ts";

const RETENTION_MS = 30 * 24 * 3600 * 1000;

export class History {
  #db: DatabaseSync;

  constructor(path: string) {
    mkdirSync(dirname(path), { recursive: true });
    this.#db = new DatabaseSync(path);
    this.#db.exec("CREATE TABLE IF NOT EXISTS quota (ts INTEGER, provider TEXT, label TEXT, used REAL)");
  }

  record(providers: ProviderUsage[], now = Date.now()): void {
    const insert = this.#db.prepare("INSERT INTO quota VALUES (?, ?, ?, ?)");
    for (const p of providers) for (const w of p.windows) insert.run(now, p.provider, w.label, w.usedPercent);
    this.#db.prepare("DELETE FROM quota WHERE ts < ?").run(now - RETENTION_MS);
  }

  since(ts: number) {
    return this.#db.prepare("SELECT ts, provider, label, used FROM quota WHERE ts >= ? ORDER BY ts").all(ts);
  }
}
