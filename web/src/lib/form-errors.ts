import type { FieldPath, FieldValues, UseFormSetError } from "react-hook-form";
import { APIError } from "@/api";

/** Map only explicitly known backend codes to fields; everything else is global. */
export function setServerFormError<T extends FieldValues>(error: unknown, setError: UseFormSetError<T>, fields: Partial<Record<string, FieldPath<T>>> = {}) {
  const name = error instanceof APIError ? fields[error.code] : undefined;
  setError(name ?? "root.server", {
    type: "server",
    message: error instanceof Error ? error.message : "Unable to save. Please try again.",
  });
}
