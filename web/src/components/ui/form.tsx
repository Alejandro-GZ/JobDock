import { useId, type ReactNode } from "react";
import { useController, type Control, type ControllerRenderProps, type FieldPath, type FieldValues } from "react-hook-form";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";

type AccessibleControl<T extends FieldValues, N extends FieldPath<T>> = ControllerRenderProps<T, N> & {
  id: string; "aria-invalid": boolean; "aria-describedby"?: string;
};

/** Connect a controlled Input, select or Radix control to its label and errors. */
export function FormField<T extends FieldValues, N extends FieldPath<T>, Output = T>({ control, name, label, description, children }: {
  control: Control<T, unknown, Output>; name: N; label: string; description?: string;
  children: (field: AccessibleControl<T, N>) => ReactNode;
}) {
  const id = useId(), { field, fieldState } = useController({ control, name });
  const descriptionID = `${id}-description`, errorID = `${id}-error`;
  const describedBy = [description ? descriptionID : "", fieldState.error ? errorID : ""].filter(Boolean).join(" ") || undefined;
  return <Field data-invalid={fieldState.invalid || undefined}>
    <FieldLabel htmlFor={id}>{label}</FieldLabel>
    {children({ ...field, id, "aria-invalid": fieldState.invalid, "aria-describedby": describedBy })}
    {description && <FieldDescription id={descriptionID}>{description}</FieldDescription>}
    <FieldError id={errorID}>{fieldState.error?.message}</FieldError>
  </Field>;
}
