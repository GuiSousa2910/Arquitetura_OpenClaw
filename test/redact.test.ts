import { test } from "node:test";
import assert from "node:assert/strict";
import { redactConfig, sanitize } from "../server/redact.ts";

test("every credential-like value leaves the exported config", () => {
  const config = {
    gateway: { auth: { token: "abc123", mode: "token" } },
    models: { providers: { x: { apiKey: "k", headers: { Authorization: "Bearer z" } } } },
    auth: { profiles: { "openai:<email>": { clientSecret: "s", refresh_token: "r", maxTokens: 5 } } },
    list: [{ password: "p" }],
  };
  const text = JSON.stringify(redactConfig(config));
  for (const secret of ["abc123", '"k"', "Bearer z", '"s"', '"r"', '"p"']) assert.ok(!text.includes(secret), secret);
  assert.ok(text.includes('"mode":"token"'));
  assert.ok(text.includes('"maxTokens":5'));
});

test("private names and e-mails are replaced wherever they appear", () => {
  const text = "Loja e loja-api em /home/ana/x, <email>, LOJA. Lojas ficam.";
  assert.equal(
    sanitize(text, { Loja: "projeto-a", ana: "usuario" }),
    "projeto-a e projeto-a-api em /home/usuario/x, <email>, projeto-a. Lojas ficam.",
  );
});

test("a longer private name wins over a shorter one inside it", () => {
  assert.equal(sanitize("ana_corp ana", { ana: "usuario", ana_corp: "<conta>" }), "<conta> usuario");
});
