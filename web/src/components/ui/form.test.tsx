// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { FormField } from "./form";
import { Input } from "./input";

const schema = z.object({
  enabled: z.boolean(), endpoint: z.string(),
  retries: z.string().transform(Number).pipe(z.number().int().min(0)),
  labels: z.array(z.object({ key: z.string().min(1, "Label is required") })),
}).superRefine((values, context) => {
  if (values.enabled && !values.endpoint.trim()) context.addIssue({ code: "custom", path: ["endpoint"], message: "Endpoint is required" });
});

function Pattern({ submit }: { submit: (data: z.output<typeof schema>) => void }) {
  const form = useForm<z.input<typeof schema>, unknown, z.output<typeof schema>>({
    resolver: zodResolver(schema, undefined, { mode: "sync" }),
    defaultValues: { enabled: false, endpoint: "", retries: "2", labels: [{ key: "" }] },
    shouldUnregister: false,
  });
  const enabled = useWatch({ control: form.control, name: "enabled" });
  const labels = useFieldArray({ control: form.control, name: "labels" });
  return <form onSubmit={form.handleSubmit(submit)}>
    <FormField control={form.control} name="enabled" label="Advanced">{({ value, ...field }) => <input {...field} type="checkbox" checked={value}/>}</FormField>
    {enabled && <FormField control={form.control} name="endpoint" label="Endpoint">{field => <Input {...field}/>}</FormField>}
    <FormField control={form.control} name="retries" label="Retries">{field => <Input {...field}/>}</FormField>
    {labels.fields.map((row, index) => <div key={row.id}>
      <FormField control={form.control} name={`labels.${index}.key`} label={`Label ${index + 1}`}>{field => <Input {...field}/>}</FormField>
      <button type="button" onClick={() => labels.remove(index)}>Remove {index + 1}</button>
    </div>)}
    <button type="button" onClick={() => labels.append({ key: "" })}>Add label</button>
    <button type="submit">Save</button>
  </form>;
}

afterEach(cleanup);
it("retains conditional fields, associates array errors and submits transformed output", async () => {
  const user = userEvent.setup(), submit = vi.fn();
  render(<Pattern submit={submit}/>);
  await user.click(screen.getByLabelText("Advanced"));
  await user.click(screen.getByText("Save"));
  expect(screen.getByText("Endpoint is required")).toBeTruthy();
  await user.type(screen.getByLabelText("Endpoint"), "local");
  await user.click(screen.getByLabelText("Advanced"));
  expect(screen.queryByLabelText("Endpoint")).toBeNull();
  await user.click(screen.getByLabelText("Advanced"));
  expect((screen.getByLabelText("Endpoint") as HTMLInputElement).value).toBe("local");
  const label = screen.getByLabelText("Label 1");
  expect(document.getElementById(label.getAttribute("aria-describedby")!)?.textContent).toBe("Label is required");
  await user.type(label, "discard");
  await user.click(screen.getByText("Add label"));
  await user.type(screen.getByLabelText("Label 2"), "keep");
  await user.click(screen.getByText("Remove 1"));
  await user.click(screen.getByText("Save"));
  expect(submit).toHaveBeenCalledTimes(1);
  expect(submit.mock.calls[0][0]).toEqual({ enabled: true, endpoint: "local", retries: 2, labels: [{ key: "keep" }] });
});
