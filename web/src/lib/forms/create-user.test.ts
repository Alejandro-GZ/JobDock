import { describe, expect, it, vi } from "vitest";
import { APIError } from "@/api";
import { setServerFormError } from "@/lib/form-errors";
import { createUserDefaults, createUserSchema, type CreateUserValues } from "./create-user";

describe("create user schema", () => {
  it("rejects blank, short and overlong usernames, short passwords and unknown roles", () => {
    for (const username of ["", "  ", "ab", "a".repeat(65)]) {
      expect(createUserSchema.safeParse({ username, password: "valid-password", role: "member" }).success).toBe(false);
    }
    expect(createUserSchema.safeParse({ username: "alice", password: "short", role: "member" }).success).toBe(false);
    expect(createUserSchema.safeParse({ username: "alice", password: "valid-password", role: "owner" }).success).toBe(false);
  });
  it("normalizes the username but preserves password whitespace", () => {
    expect(createUserSchema.parse({ username: " alice ", password: " secret value ", role: "admin" })).toEqual({ username: "alice", password: " secret value ", role: "admin" });
    expect(createUserDefaults).toEqual({ username: "", password: "", role: "member" });
  });
  it("matches backend UTF-8 byte bounds", () => {
    expect(createUserSchema.safeParse({ username: "éé", password: "é".repeat(6), role: "member" }).success).toBe(true);
    expect(createUserSchema.safeParse({ username: "é".repeat(33), password: "valid-password", role: "member" }).success).toBe(false);
  });
});

describe("server form errors", () => {
  it("maps explicitly known codes to fields and leaves other failures on the form", () => {
    const setError = vi.fn();
    setServerFormError<CreateUserValues>(new APIError(422, "invalid_username", "Unavailable username"), setError, { invalid_username: "username" });
    expect(setError).toHaveBeenLastCalledWith("username", { type: "server", message: "Unavailable username" });
    setServerFormError(new APIError(409, "conflict", "Account already exists"), setError);
    expect(setError).toHaveBeenLastCalledWith("root.server", { type: "server", message: "Account already exists" });
    setServerFormError(null, setError);
    expect(setError).toHaveBeenLastCalledWith("root.server", { type: "server", message: "Unable to save. Please try again." });
  });
});
