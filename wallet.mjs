import {
  randomBytes,
  publicEncrypt,
  sign,
  constants,
  createCipheriv,
} from "node:crypto";
import { gzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
const env = process.env;
const b64 = (x) => Buffer.from(x).toString("base64url");
// Huawei hms-wallet-severdemo 27f290d uses ASCII hex key bytes and signs the plaintext.
export function claim(
  serial,
  privateKey,
  appId,
  publicKey = readFileSync(new URL("./huawei.pem", import.meta.url)),
) {
  const payload = JSON.stringify({ instanceIds: [serial], iss: appId });
  const header = b64("alg=RSA-OAEP, enc=A128GCM, kid=1, zip=gzip");
  const key = randomBytes(16).toString("hex");
  const wrapped = b64(
    publicEncrypt(
      { key: publicKey, oaepHash: "sha256" },
      Buffer.from(key),
    ).toString("base64"),
  );
  const iv = randomBytes(12),
    encoded = b64(iv.toString("hex").toUpperCase());
  const cipher = createCipheriv("aes-256-gcm", Buffer.from(key), iv);
  const body = Buffer.concat([
    cipher.update(payload),
    cipher.final(),
    cipher.getAuthTag(),
  ]);
  const sig = sign(
    "sha256",
    Buffer.from([header, key, encoded, payload].join(".")),
    {
      key: privateKey,
      padding: constants.RSA_PKCS1_PSS_PADDING,
      saltLength: 32,
    },
  );
  const token = [
    header,
    wrapped,
    encoded,
    b64(gzipSync(body.toString("hex").toUpperCase())),
    sig.toString("base64"),
  ].join(".");
  if (token.length > 2000) throw Error("Claim too long");
  return token;
}
const field = (key, value, label) => ({ key, value, label });
export function build(e, url) {
  const ids = {
    passTypeIdentifier: env.SERVICE_ID,
    passStyleIdentifier: env.MODEL_ID,
  };
  const org = env.ORGANIZATION || "Example Group";
  return {
    model: {
      ...ids,
      organizationName: org,
      passVersion: "1.0",
      fields: {
        commonFields: [
          field("logo", env.LOGO_URL),
          field("name", "Employee business card"),
          field("merchantName", org),
        ],
      },
    },
    instance: {
      ...ids,
      organizationPassId: e.id,
      serialNumber: e.id,
      fields: {
        status: {
          state: e.active ? "active" : "inactive",
          effectTime: e.created,
          expireTime: e.expires,
        },
        barCode: {
          type: "qrCode",
          value: url,
          text: "Save contact",
          encoding: "UTF-8",
        },
        commonFields: [
          field("cardNumber", e.id, "Reference"),
          field("memberName", e.name, "Name"),
        ],
        appendFields: [
          field("designation", e.title, "Title"),
          field("arabicName", e.arName, "الاسم"),
          field("arabicTitle", e.arTitle, "المسمى الوظيفي"),
          field("mobile", e.mobile, "Mobile"),
          field("email", e.email, "Email"),
        ].filter((f) => f.value),
      },
    },
  };
}
async function request(url, options) {
  const res = await fetch(url, {
    ...options,
    redirect: "error",
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) throw Error("Provider HTTP " + res.status);
  const data = await res.json();
  if (data.error || Number(data.returnCode ?? 0) !== 0)
    throw Error("Provider rejected request");
  return data;
}
export async function publish(action, card) {
  const { APP_ID, APP_SECRET, API_ORIGIN, WEB_ORIGIN, PRIVATE_KEY } = env;
  const token =
    action === "create"
      ? claim(
          card.instance.serialNumber,
          PRIVATE_KEY.replaceAll("\\n", "\n"),
          APP_ID,
        )
      : null;
  const { access_token } = await request(
    "https://oauth-login.cloud.huawei.com/oauth2/v3/token",
    {
      method: "POST",
      body: new URLSearchParams({
        client_id: APP_ID,
        client_secret: APP_SECRET,
        grant_type: "client_credentials",
      }),
    },
  );
  if (!access_token) throw Error("OAuth failed");
  const path =
    action === "model"
      ? "model"
      : action === "create"
        ? "instance"
        : "instance/" + card.instance.serialNumber;
  const result = await request(API_ORIGIN + "/hmspass/v1/loyalty/" + path, {
    method: action === "update" ? "PUT" : "POST",
    headers: {
      Authorization: "Bearer " + access_token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(action === "model" ? card.model : card.instance),
  });
  if (action !== "model" && result.serialNumber !== card.instance.serialNumber)
    throw Error("Check remote serial");
  return token
    ? WEB_ORIGIN +
        "/walletkit/consumer/pass/save?" +
        (env.CLAIM_PARAMETER || "content") +
        "=" +
        encodeURIComponent(token)
    : null;
}
