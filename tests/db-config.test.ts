import { describe, expect, it } from "vitest";
import { connectionConfig } from "../src/lib/db";

describe("connectionConfig", () => {
  const remote = "postgresql://postgres.ref:p%40ss@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres";
  it("leaves local databases alone", () => {
    expect(connectionConfig({}).ssl).toBeUndefined();
    expect(connectionConfig({ DATABASE_URL: "postgres://u:p@db:5432/x" }).ssl).toBeUndefined();
  });
  it("always verifies remote certificates, whatever sslmode says", () => {
    for (const s of ["", "?sslmode=require", "?sslmode=no-verify"]) {
      const c = connectionConfig({ DATABASE_URL: remote + s });
      expect(c.ssl).toEqual({ rejectUnauthorized: true });
      expect(c.connectionString).toBe(remote);
    }
  });
  it("accepts a pasted CA and reports a missing file", () => {
    const ca = "-----BEGIN CERTIFICATE-----\\nabc\\n-----END CERTIFICATE-----";
    expect(connectionConfig({ DATABASE_URL: remote, DATABASE_SSL_CA: ca }).ssl).toEqual({
      ca: "-----BEGIN CERTIFICATE-----\nabc\n-----END CERTIFICATE-----",
      rejectUnauthorized: true,
    });
    expect(() => connectionConfig({ DATABASE_URL: remote, DATABASE_SSL_CA: "/tidak/ada.crt" })).toThrow("tidak ditemukan");
  });
});
