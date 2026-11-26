export type AdminClaims = {
  admin: true;
  email: string;
};

type JwtPayload = AdminClaims & {
  sub?: string;
  iat?: number;
  exp?: number;
};

function encodeBase64Url(value: string | Uint8Array): string {
  const bytes =
    typeof value === "string" ? new TextEncoder().encode(value) : value;
  let binary = "";

  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function decodeBase64Url(value: string): ArrayBuffer {
  const base64 = value
    .replace(/-/g, "+")
    .replace(/_/g, "/")
    .padEnd(Math.ceil(value.length / 4) * 4, "=");
  const binary = atob(base64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);

  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }

  return buffer;
}

async function importKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

export async function createAdminToken(
  email: string,
  secret: string,
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = encodeBase64Url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = encodeBase64Url(
    JSON.stringify({
      admin: true,
      email,
      sub: email,
      iat: now,
      exp: now + 60 * 60 * 24 * 7,
    } satisfies JwtPayload),
  );
  const data = `${header}.${payload}`;
  const signature = await crypto.subtle.sign(
    "HMAC",
    await importKey(secret),
    new TextEncoder().encode(data),
  );

  return `${data}.${encodeBase64Url(new Uint8Array(signature))}`;
}

export async function verifyAdminToken(
  token: string,
  secret: string,
): Promise<AdminClaims> {
  const parts = token.split(".");
  if (parts.length !== 3) {
    throw new Error("Malformed token");
  }

  const [header, payload, signature] = parts;
  const valid = await crypto.subtle.verify(
    "HMAC",
    await importKey(secret),
    decodeBase64Url(signature),
    new TextEncoder().encode(`${header}.${payload}`),
  );

  if (!valid) {
    throw new Error("Invalid token signature");
  }

  const claims = JSON.parse(
    new TextDecoder().decode(new Uint8Array(decodeBase64Url(payload))),
  ) as JwtPayload;

  if (claims.exp !== undefined && claims.exp <= Math.floor(Date.now() / 1000)) {
    throw new Error("Token expired");
  }

  if (claims.admin !== true) {
    throw new Error("Admin claim required");
  }

  if (typeof claims.email !== "string" || claims.email.length === 0) {
    throw new Error("Admin email claim required");
  }

  return { admin: true, email: claims.email };
}
