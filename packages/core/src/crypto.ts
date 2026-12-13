import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  scryptSync,
} from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const KEY_LENGTH = 32;

function deriveKey(password: string, salt: Buffer): Buffer {
  return scryptSync(password, salt, KEY_LENGTH);
}

/**
 * Encrypts a secret string with AES-256-GCM using a key derived from the
 * master password via scrypt. Output format: `salt:iv:tag:ciphertext` (hex).
 */
export function encryptSecret(plaintext: string, password: string): string {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = deriveKey(password, salt);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const ciphertext = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return [salt, iv, tag, ciphertext]
    .map((buf) => buf.toString("hex"))
    .join(":");
}

/** Decrypts a payload produced by `encryptSecret`. */
export function decryptSecret(payload: string, password: string): string {
  const [saltHex, ivHex, tagHex, dataHex] = payload.split(":");
  if (!saltHex || !ivHex || !tagHex || !dataHex) {
    throw new Error("Invalid encrypted payload");
  }
  const key = deriveKey(password, Buffer.from(saltHex, "hex"));
  const decipher = createDecipheriv(
    ALGORITHM,
    key,
    Buffer.from(ivHex, "hex"),
  );
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  return Buffer.concat([
    decipher.update(Buffer.from(dataHex, "hex")),
    decipher.final(),
  ]).toString("utf8");
}
