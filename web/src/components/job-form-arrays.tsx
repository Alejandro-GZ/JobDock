import { useId } from "react";
import { useFieldArray, useFormContext, useWatch } from "react-hook-form";
import { Plus, Trash2 } from "lucide-react";
import { newPair, validatePairs } from "@/components/key-value-editor";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import type { NewJobValues } from "@/lib/forms/new-job";
import type { Secret } from "@/types";

export function JobPairsEditor({ name, mode, keySuggestions = [], valueSuggestions = [] }: {
  name: "env" | "labels" | "selectors"; mode: "environment" | "labels" | "selector";
  keySuggestions?: string[]; valueSuggestions?: string[];
}) {
  const { control, register, formState: { errors } } = useFormContext<NewJobValues>();
  const rows = useFieldArray({ control, name });
  const values = useWatch({ control, name });
  const immediate = validatePairs(values, mode);
  const id = useId();
  return <div className="space-y-2">
    <datalist id={`${id}-keys`}>{keySuggestions.map(value => <option key={value} value={value}/>)}</datalist>
    <datalist id={`${id}-values`}>{valueSuggestions.map(value => <option key={value} value={value}/>)}</datalist>
    {rows.fields.map((row, index) => {
      const keyError = errors[name]?.[index]?.key?.message ?? immediate[values[index]?.id];
      const valueError = errors[name]?.[index]?.value?.message;
      return <div key={row.id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_32px] gap-2">
        <div><Input {...register(`${name}.${index}.key`)} aria-label={`${mode} key`} aria-invalid={Boolean(keyError)} aria-describedby={keyError ? `${row.id}-key-error` : undefined} list={`${id}-keys`} placeholder="Key" onPaste={event => {
          const text = event.clipboardData.getData("text");
          if (!text.includes("\n")) return;
          event.preventDefault();
          const parsed = text.split(/\r?\n/).filter(Boolean).map(line => {
            const split = line.indexOf("=");
            return { ...newPair(), key: split < 0 ? line.trim() : line.slice(0, split).trim(), value: split < 0 ? "" : line.slice(split + 1) };
          });
          // Preserve existing rows and their registrations, including an edited paste target.
          if (!values[index].key && !values[index].value) { rows.remove(index); rows.insert(index, parsed); }
          else rows.append(parsed);
        }}/><FieldError id={`${row.id}-key-error`}>{keyError}</FieldError></div>
        <div><Input {...register(`${name}.${index}.value`)} aria-label={`${mode} value`} aria-invalid={Boolean(valueError)} aria-describedby={valueError ? `${row.id}-value-error` : undefined} list={`${id}-values`} placeholder="Value"/><FieldError id={`${row.id}-value-error`}>{valueError}</FieldError></div>
        <Button type="button" variant="ghost" size="icon" aria-label="Remove row" onClick={() => rows.remove(index)}><Trash2 className="size-4"/></Button>
      </div>;
    })}
    <Button type="button" variant="outline" size="sm" onClick={() => rows.append(newPair())}><Plus className="size-4"/> Add row</Button>
  </div>;
}

export function JobSecretFields({ secrets }: { secrets: Secret[] }) {
  const { control, register, formState: { errors } } = useFormContext<NewJobValues>();
  const rows = useFieldArray({ control, name: "secretRefs" });
  const values = useWatch({ control, name: "secretRefs" });
  return <div className="space-y-2">{rows.fields.map((row, index) => {
    const error = errors.secretRefs?.[index];
    return <div key={row.id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_110px_32px] gap-2">
      <div><select {...register(`secretRefs.${index}.name`)} aria-label="Secret" aria-invalid={Boolean(error?.name)} aria-describedby={error?.name ? `${row.id}-name` : undefined} className="h-9 w-full rounded-md border bg-transparent px-3 text-sm"><option value="">Select secret</option>{secrets.filter(secret => secret.kind !== "registry").map(secret => <option key={secret.id} value={secret.name}>{secret.name}</option>)}</select><FieldError id={`${row.id}-name`}>{error?.name?.message}</FieldError></div>
      <div><Input {...register(`secretRefs.${index}.target`)} aria-label="Secret target" aria-invalid={Boolean(error?.target)} aria-describedby={error?.target ? `${row.id}-target` : undefined} placeholder={values[index]?.mode === "file" ? "config.json" : "API_TOKEN"}/><FieldError id={`${row.id}-target`}>{error?.target?.message}</FieldError></div>
      <select {...register(`secretRefs.${index}.mode`)} aria-label="Secret mode" className="h-9 rounded-md border bg-transparent px-2 text-sm"><option value="file">File</option><option value="env">Environment</option></select>
      <Button type="button" variant="ghost" size="icon" aria-label="Remove secret" onClick={() => rows.remove(index)}>×</Button>
    </div>;
  })}<Button type="button" variant="outline" size="sm" onClick={() => rows.append({ name: "", target: "", mode: "file" })}>Add secret</Button></div>;
}
