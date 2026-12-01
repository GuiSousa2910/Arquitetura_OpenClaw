import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadSettings, saveSettings, validateSettings } from "../server/settings.ts";
import { settings } from "./fixtures.ts";

const dir = () => mkdtempSync(join(tmpdir(), "maestro-"));

test("missing file yields unmanaged defaults with the seven agents", () => {
  const s = loadSettings(join(dir(), "maestro.json"));
  assert.equal(s.managed, false);
  assert.deepEqual(
    s.agents.map((a) => a.id),
    ["main", "arquiteto", "backend", "frontend", "testes", "revisor", "rapido"],
  );
});

test("save then load round-trips", () => {
  const path = join(dir(), "maestro.json");
  saveSettings(path, settings());
  assert.deepEqual(loadSettings(path), settings());
  assert.ok(readFileSync(path, "utf8").endsWith("\n"));
});

test("validation rejects bad input", () => {
  assert.throws(() => validateSettings({ ...settings(), threshold: 0 }), /threshold/);
  assert.throws(
    () => validateSettings(settings({ agents: [{ id: "main", description: "", chain: [], readOnly: "sim" as never }] })),
    /readOnly/,
  );
  assert.throws(
    () => validateSettings(settings({ agents: [{ id: "main", description: "", chain: [], effort: "turbo" }] })),
    /effort/,
  );
  assert.throws(() => validateSettings(settings({ agents: [{ id: "../x", description: "", chain: [] }] })), /agent id/);
  assert.throws(
    () => validateSettings(settings({ agents: [{ id: "main", description: "", chain: ["rm -rf"] }] })),
    /target/,
  );
  assert.throws(() => validateSettings(settings({ routes: [{ task: "t", agent: "ghost" }] })), /route/);
  assert.throws(
    () => validateSettings(settings({ agents: [{ id: "solo", description: "", chain: [] }], routes: [] })),
    /main/,
  );
});

test("planner and task effort must refer to things that exist", () => {
  assert.throws(() => validateSettings(settings({ planner: "ghost" })), /planner/);
  assert.throws(() => validateSettings(settings({ routes: [{ task: "t", agent: "main", effort: "turbo" }] })), /route/);
  validateSettings(settings({ planner: "arquiteto", routes: [{ task: "t", agent: "main", effort: "standard" }] }));
});
