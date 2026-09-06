import { z } from "zod";

// Login sends exact credentials; account creation rules do not apply here.
export const loginSchema = z.object({
  username: z.string().refine(value => value.trim().length > 0, "Username is required"),
  password: z.string().min(1, "Password is required"),
});
export type LoginValues = z.infer<typeof loginSchema>;
export const loginDefaults: LoginValues = { username: "", password: "" };
