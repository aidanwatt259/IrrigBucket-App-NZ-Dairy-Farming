import { randomInt } from "node:crypto";
import type { FarmRole } from "./supabase";

/** Unambiguous characters: no 0/O or 1/I. */
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export type ClaimDecision = "join" | "already" | "wrong_account";

/** Strip spaces and hyphens and uppercase, so "ab-cd 23" matches "ABCD23". */
export function normalizeClaimCode(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.replace(/[\s-]/g, "").toUpperCase();
}

/** A claim code is 8 characters from the share alphabet. */
export function isClaimCode(value: string): boolean {
  return value.length === 8 && [...value].every((char) => ALPHABET.includes(char));
}

export function generateClaimCode(): string {
  let code = "";
  for (let i = 0; i < 8; i++) code += ALPHABET[randomInt(ALPHABET.length)];
  return code;
}

/**
 * A farmer who is not already on the farm may join. Anyone already a member
 * (including the consultant who owns it) just gets the farm again. A
 * consultant who is not a member cannot claim it.
 */
export function decideClaim(params: {
  accountType: "farmer" | "consultant";
  existingRole: FarmRole | null;
}): ClaimDecision {
  if (params.existingRole) return "already";
  if (params.accountType !== "farmer") return "wrong_account";
  return "join";
}
