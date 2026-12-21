import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { claim, build, publish } from "./wallet.mjs";
test("browser claim and provider requests", async (t) => {
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const key = privateKey.export({ format: "pem", type: "pkcs8" });
  const token = claim("employee", key, "123");
  assert.equal(token.split(".").length, 5);
  assert.ok(token.length < 2000);
  Object.assign(process.env, {
    APP_ID: "123",
    PRIVATE_KEY: key,
    API_ORIGIN: "https://api.example.com",
    WEB_ORIGIN: "https://example.com",
  });
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    calls.push([url, opts.method]);
    return Response.json(
      url.includes("oauth")
        ? { access_token: "demo" }
        : { serialNumber: "abc" },
    );
  });
  const card = build({ id: "abc", active: true }, "https://example.com");
  await publish("model", card);
  assert.match(
    await publish("create", card),
    /^https:\/\/example.com\/walletkit\/consumer\/pass\/save\?content=/,
  );
  await publish("update", card);
  assert.deepEqual(calls.at(-1), [
    "https://api.example.com/hmspass/v1/loyalty/instance/abc",
    "PUT",
  ]);
});
test("preview, profile, revocation and admin access", async (t) => {
  Object.assign(process.env, {
    VERCEL: "",
    LIVE: "false",
    DATABASE_URL: "",
    ADMIN_TOKEN: "local",
    NODE_ENV: "test",
  });
  const { default: app } = await import("./index.mjs");
  const server = app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening",resolve)); t.after(() => server.close());
  const base = "http://127.0.0.1:" + server.address().port;
  const post = (path, data) =>
    fetch(base + path, {
      method: "POST",
      headers: {
        Authorization: "Bearer local",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(data),
    });
  assert.equal((await fetch(base + "/employees")).status, 401);
  const e = await (
    await post("/employees", {
      name: "Sam",
      title: "Test",
      arName: "سام",
      arTitle: "",
      mobile: "+971000000",
      email: "a@example.com",
      expires: "2099-01-01",
      active: true,
    })
  ).json();
  const profile = base + "/profile/" + e.id;
  assert.equal((await (await fetch(profile)).json()).arName, "سام");
  const { preview } = await (
    await post("/wallet/" + e.id + "/create", {})
  ).json();
  assert.ok(preview.instance.fields.barCode.value.endsWith(e.id));
  await post("/employees", { ...e, active: false });
  assert.equal((await fetch(profile)).status, 404);
});

