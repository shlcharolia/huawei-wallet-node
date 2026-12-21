import express from "express";
import cors from "cors";
import { randomUUID } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import { build, publish } from "./wallet.mjs";
const env = process.env,
  live = env.LIVE === "true";
const origin = env.FRONTEND || "http://localhost:5173";
const sql = env.DATABASE_URL && neon(env.DATABASE_URL);
const memory = new Map();
const app = express();
export default app;
app.use(cors({ origin }), express.json({ limit: "12kb" }), (req, res, next) => {
  res.set("Cache-Control", "no-store");
  if (
    (live || env.VERCEL) &&
    (!sql || !env.ADMIN_TOKEN || !env.FRONTEND?.startsWith("https://"))
  )
    return res.sendStatus(503);
  next();
});
async function read(id) {
  return sql
    ? (await sql`select data from employees where id=${id}`)[0]?.data
    : memory.get(id);
}
const valid = (e) => e && e.active && Date.parse(e.expires) > Date.now();
app.get("/profile/:id", async (req, res) => {
  const e = await read(req.params.id);
  if (!valid(e)) return res.sendStatus(404);
  const { name, title, arName, arTitle, email, mobile } = e;
  res.json({
    name,
    title,
    arName,
    arTitle,
    email,
    mobile,
    organization: env.ORGANIZATION || "Example Group",
  });
});
app.use((req, res, next) => {
  if (
    env.ADMIN_TOKEN
      ? req.headers.authorization !== "Bearer " + env.ADMIN_TOKEN
      : req.headers.origin && req.headers.origin !== origin
  )
    return res.sendStatus(401);
  next();
});
app.get("/employees", async (req, res) => {
  const rows = sql
    ? (await sql`select data from employees order by id`).map((r) => r.data)
    : [...memory.values()];
  res.json({ rows, live, organization: env.ORGANIZATION || "Example Group" });
});
app.post("/employees", async (req, res) => {
  const body = req.body || {},
    old = body.id ? await read(body.id) : null;
  if (body.id && !old) return res.sendStatus(404);
  const e = old || {
    id: randomUUID().replaceAll("-", ""),
    created: new Date().toISOString(),
    issued: false,
  };
  const patch = {};
  for (const key of ["name", "title", "arName", "arTitle", "email", "mobile"]) {
    const v = body[key];
    if (typeof v !== "string" || v.length > 120 || /[\x00-\x1f]/.test(v))
      return res.sendStatus(400);
    patch[key] = v.trim();
  }
  if (
    !patch.name ||
    !/^\S+@\S+\.\S+$/.test(patch.email) ||
    !/^\+?[\d ()-]{5,25}$/.test(patch.mobile) ||
    !Number.isFinite(Date.parse(body.expires)) ||
    typeof body.active !== "boolean"
  )
    return res.sendStatus(400);
  const data = {
    ...e,
    ...patch,
    active: body.active,
    expires: new Date(body.expires).toISOString(),
  };
  if (sql)
    await sql`insert into employees(id,data) values(${e.id},${JSON.stringify(data)}::jsonb) on conflict(id) do update set data=excluded.data`;
  else memory.set(e.id, data);
  res.json(data);
});
app.post("/wallet/:id/:action", async (req, res) => {
  const { id, action } = req.params;
  const e = await read(id);
  if (!e || !["model", "create", "update", "preview"].includes(action))
    return res.sendStatus(404);
  const card = build(e, origin + "/?profile=" + id);
  if (action === "preview" || !live) return res.json({ preview: card });
  if (
    ![
      "APP_ID",
      "APP_SECRET",
      "PRIVATE_KEY",
      "SERVICE_ID",
      "MODEL_ID",
      "LOGO_URL",
      "ORGANIZATION",
      "API_ORIGIN",
      "WEB_ORIGIN",
    ].every((k) => env[k]) ||
    ![env.API_ORIGIN, env.WEB_ORIGIN].every((v) =>
      /^https:\/\/[\w.-]+$/.test(v),
    )
  )
    return res.sendStatus(503);
  if (action === "create" && (e.issued || !valid(e)))
    return res.sendStatus(409);
  const link = await publish(action, card);
  if (link)
    await sql`update employees set data=jsonb_set(data,'{issued}','true') where id=${id}`;
  res.json({ link });
});
app.use((err, req, res, next) =>
  res
    .status(502)
    .json({
      error:
        "Check database or Wallet configuration and remote state before retrying",
    }),
);
if (!env.VERCEL && env.NODE_ENV !== "test")
  app.listen(Number(env.PORT || 3000), "127.0.0.1");
