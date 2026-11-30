import test from "node:test";
import assert from "node:assert/strict";
import { decideClaim, generateClaimCode, isClaimCode, normalizeClaimCode } from "./farmClaim";

test("normalizeClaimCode ignores spaces, hyphens and case", () => {
  assert.equal(normalizeClaimCode("  ab-cd 23ef "), "ABCD23EF");
  assert.equal(normalizeClaimCode(null), "");
});

test("generated codes are 8 unambiguous characters", () => {
  const code = generateClaimCode();
  assert.equal(isClaimCode(code), true);
  assert.equal(/[01IO]/.test(code), false);
});

test("a farmer who is not a member can join", () => {
  assert.equal(decideClaim({ accountType: "farmer", existingRole: null }), "join");
});

test("an existing member is not given a second role", () => {
  assert.equal(decideClaim({ accountType: "farmer", existingRole: "farmer" }), "already");
  assert.equal(decideClaim({ accountType: "consultant", existingRole: "owner" }), "already");
});

test("a consultant who is not on the farm cannot claim it", () => {
  assert.equal(decideClaim({ accountType: "consultant", existingRole: null }), "wrong_account");
});
