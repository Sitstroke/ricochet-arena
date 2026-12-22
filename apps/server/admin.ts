import { argon2Sync, pbkdf2Sync, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const file = process.env.ARENA_ADMIN_FILE
  ? pathToFileURL(resolve(process.env.ARENA_ADMIN_FILE))
  : new URL("../../admin.local", import.meta.url);
const config = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : undefined;
export const adminConfigured = !!config;
export const offlineVerifier: string | undefined = config?.offline;

function derive(message: string, nonce: Buffer) {
  return argon2Sync("argon2id", {
    message,
    nonce,
    memory: 19456,
    passes: 2,
    parallelism: 1,
    tagLength: 32,
  });
}

// Only the database worker performs the costlier password check.
export function verifyPin(message: string) {
  if (!config || !/^\d{6}$/.test(message)) return false;
  const key = derive(message, Buffer.from(config.nonce, "hex"));
  return timingSafeEqual(key, Buffer.from(config.expected, "hex"));
}

if (import.meta.main) {
  if (config) {
    console.log("本机已设置管理员密码，保留原配置。");
  } else {
    const pin = process.env.ARENA_ADMIN_PIN ?? String(randomInt(100000, 1000000));
    if (!/^\d{6}$/.test(pin)) throw Error("管理员密码需为 6 位数字");
    const nonce = randomBytes(16);
    const salt = randomBytes(16);
    const local = {
      nonce: nonce.toString("hex"),
      expected: derive(pin, nonce).toString("hex"),
      offline: salt.toString("hex") + "." + pbkdf2Sync(pin, salt, 310000, 32, "sha256").toString("hex"),
    };
    writeFileSync(file, JSON.stringify(local, null, 2), { mode: 0o600, flag: "wx" });
    if (!process.env.ARENA_ADMIN_PIN) console.log("管理员密码（仅显示一次）", pin);
    console.log("已生成 admin.local。请重启游戏服务，单机版需重新构建。");
  }
}
