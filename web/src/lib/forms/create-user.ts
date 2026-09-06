import { z } from "zod";

const byteLength = (value: string) => new TextEncoder().encode(value).length;
// The Go API measures UTF-8 bytes; do not silently impose a different policy.
export const createUserSchema = z.object({
  username: z.string().trim().refine(value => byteLength(value) >= 3 && byteLength(value) <= 64, "Username must contain between 3 and 64 characters"),
  password: z.string().refine(value => byteLength(value) >= 12, "Password must contain at least 12 characters"),
  role: z.enum(["member", "admin"]),
});
export type CreateUserValues = z.infer<typeof createUserSchema>;
export const createUserDefaults: CreateUserValues = { username: "", password: "", role: "member" };
