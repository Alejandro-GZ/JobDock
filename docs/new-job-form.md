# Unified New Job form (point 17)

`web/src/views/new-job.tsx` uses one `useForm<NewJobValues>` with the complete
inventory-aware Zod resolver. FormProvider exposes the same form to resource
controls and list editors. All editable values live there: source, runtime
overrides, resources, affinity, environment, labels, selectors, secrets and input
files. The memory display unit is also a form value; serialization omits it.

Only wizard navigation (step/direction) and remote build/plan responses remain
in React state. Nodes, secrets and capabilities are queries; preparation and
creation use mutations. A focus ref coordinates navigation to invalid fields.

## Lists and controls

`web/src/components/job-form-arrays.tsx` provides environment, label, selector
and secret editors. Each uses useFieldArray and its generated field.id as the
React key. Registered inputs update individual values without remounting rows.
Add/remove operations retain other rows, their values and error associations.
Multiline paste preserves everything after the first `=` and inserts new rows
without rebuilding unrelated registrations. Suggestions remain available.

Secret names, targets and injection modes remain together when earlier rows are
removed. Errors reference controls through aria-describedby and aria-invalid;
existing key/value feedback remains. Resource controls use shared FormField,
including refs on the numeric inputs. Command and working-directory labels now
target their actual inputs.

Runtime files remain a File[] in React Hook Form, updated atomically with
setValue rather than useFieldArray of plain row objects. This preserves File
identity and the existing multipart contract. The native file input is registered
for focus; selected files are listed separately and removal updates that form
value. Source files and runtime files remain separate.

## Validation and requests

Continue validates the current step's field paths. Invalid Execution fields stop
analysis; invalid resources stop progression to Environment & placement. The
point-16 browser check now expects invalid CPU to stop at Resources.

Final native form submission uses handleSubmit and passes the validated snapshot
to the create mutation. An invalid submit opens the step containing the first
error and focuses its registered control. Field errors and a summary explain the
failure. Enter advances the current step or submits the final step. Non-submit
actions explicitly use type="button".

Pending requests disable editable controls and wizard navigation; repeat submits
are guarded. Backend errors appear below the wizard without discarding values,
files or rows. Auto detection/review, Dockerfile confirmation, managed-image
waiting and OCI submission remain unchanged. Hardware/selector calculations read
the same form values used for validation and serialization. Changing build inputs
still discards the previous detection.

shouldUnregister=false and the existing mounted panels preserve values between
steps and source modes. jobSpecFromValues produces the same API contract, omits
empty optional affinity and keeps explicit empty GPU UUID defaults in the form.

## Verification

From `web`:

```sh
npm run build
npx vitest run src/lib/forms/new-job.test.ts src/lib/forms/build-source.test.ts src/lib/builds.test.ts
npm run test:e2e:routes -- --grep "New Job schema|Build source|New Job preserves|New Job form arrays"
npm run test:e2e:ui -- --grep "view /jobs/new|New Job retains"
```

- 35 schema/serialization checks pass.
- 12 Auto/Dockerfile/OCI cases preserve analysis, retry, confirmation and payloads.
- 8 motion cases preserve mounted controls, values and reduced-motion behavior.
- 4 schema cases verify step validation, duplicate keys and incomplete secrets.
- 4 new array/retry cases cover multiline paste, removal of earlier rows, secret
  error focus, memory units, GPU/CPU affinity, labels/selectors, File retention,
  multipart payloads and duplicate prevention during server failure/retry.
- 8 existing baseline/retention cases pass with unchanged image references.

Production and standalone-report builds pass. Axe audits cover Execution and the
populated Environment & placement panel in both themes and device sizes. Retry
screenshots were also reviewed. API writes are intercepted: no real jobs/builds
are created. Remote CI awaits a push.
