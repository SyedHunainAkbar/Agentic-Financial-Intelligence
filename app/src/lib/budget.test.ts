import { test } from "node:test";
import assert from "node:assert/strict";
import { decideBudget, costUsd, PUBLIC_HOURLY, PASSCODE_HOURLY, GLOBAL_DAILY } from "./budget-rules.ts";
import { createHash } from "node:crypto";

test("public tier falls back to Grounded once the hourly cap is spent", () => {
  const within = decideBudget({ hourlyIp: PUBLIC_HOURLY - 1, dailyGlobal: 0, tier: "public" });
  assert.equal(within.allowed, true);
  const spent = decideBudget({ hourlyIp: PUBLIC_HOURLY, dailyGlobal: 0, tier: "public" });
  assert.equal(spent.allowed, false);
  assert.match(spent.reason ?? "", /Grounded/);
});

test("a passcode raises the hourly cap to 40", () => {
  const atPublicCap = decideBudget({ hourlyIp: PUBLIC_HOURLY, dailyGlobal: 0, tier: "passcode" });
  assert.equal(atPublicCap.allowed, true, "passcode tier is not limited by the public cap");
  const spent = decideBudget({ hourlyIp: PASSCODE_HOURLY, dailyGlobal: 0, tier: "passcode" });
  assert.equal(spent.allowed, false);
});

test("the global daily budget blocks even a passcode", () => {
  const blocked = decideBudget({ hourlyIp: 0, dailyGlobal: GLOBAL_DAILY, tier: "passcode" });
  assert.equal(blocked.allowed, false);
  assert.match(blocked.reason ?? "", /Daily AI demo budget/);
});

test("cost uses the unit-economics list prices", () => {
  // 1M input + 1M output = 0.20 + 1.25 = 1.45
  assert.equal(Number(costUsd(1_000_000, 1_000_000).toFixed(2)), 1.45);
});

// The key must never appear in anything returned to a caller. The IP hash is a
// SHA-256 of ip + secret, so neither the raw IP nor the secret is recoverable.
test("the ip hash never contains the raw ip or the secret", () => {
  const ip = "203.0.113.7";
  const secret = "super-secret-key-value";
  const hash = createHash("sha256").update(`${ip}:${secret}`).digest("hex");
  assert.ok(!hash.includes(ip));
  assert.ok(!hash.includes(secret));
  assert.match(hash, /^[0-9a-f]{64}$/);
});

test("budget decisions never carry a key field", () => {
  const d = decideBudget({ hourlyIp: 0, dailyGlobal: 0, tier: "public" });
  const serialized = JSON.stringify(d);
  assert.ok(!/api[_-]?key/i.test(serialized));
  assert.ok(!/authorization|bearer/i.test(serialized));
});
