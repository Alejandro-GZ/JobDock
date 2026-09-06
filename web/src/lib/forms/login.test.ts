import { expect, it } from "vitest";
import { loginDefaults, loginSchema } from "./login";

it("requires both credentials and rejects a blank username", () => {
  const result = loginSchema.safeParse(loginDefaults);
  expect(result.success).toBe(false);
  if (!result.success) expect(result.error.issues.map(issue => issue.path[0])).toEqual(["username", "password"]);
  expect(loginSchema.safeParse({ username: "  ", password: "password" }).success).toBe(false);
});

it("preserves credentials without applying account creation length rules", () => {
  const values = { username: " u ", password: " p " };
  expect(loginSchema.parse(values)).toEqual(values);
  expect(loginSchema.parse({ username: "u", password: " " }).password).toBe(" ");
});
