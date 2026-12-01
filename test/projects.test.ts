import { test } from "node:test";
import assert from "node:assert/strict";
import { toLinuxPath, validateProjects } from "../server/projects.ts";

test("Windows paths are converted to their WSL mount", () => {
  assert.equal(toLinuxPath('"C:\\Users\\u\\Documents\\Loja\\"'), "/mnt/c/Users/u/Documents/Loja");
  assert.equal(toLinuxPath("/home/u/projects/x/"), "/home/u/projects/x");
});

test("folders that expose a whole disk or profile are refused", () => {
  for (const path of ["/", "/mnt/c", "/mnt/c/Users/u", "/home/u", "relativa", "/home/u/../v/x", "C:\\"]) {
    assert.throws(() => validateProjects([{ name: "x", path }]), /project/, path);
  }
  assert.equal(validateProjects([{ name: "Loja", path: "C:\\Users\\u\\Loja" }])[0].path, "/mnt/c/Users/u/Loja");
});
