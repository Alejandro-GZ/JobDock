# Complete New Job schema (point 16)

`web/src/lib/forms/new-job.ts` defines the complete editable job model, inferred
types, fresh defaults, inventory-aware schema factory and API serialization.
It extends the source schema introduced in point 15, retaining Auto, Dockerfile
and OCI validation. Point 17 connects the complete [New Job form](new-job-form.md)
to this resolver, including per-step validation and dynamic arrays.

## Rules

| Fields | Validation |
| --- | --- |
| Name and image | Trimmed name is 3-120 UTF-8 bytes; OCI requires an image of at most 512 bytes. |
| Source and Dockerfile | Real, nonempty supported archive; normalized relative paths, no parent traversal, backslash, colon or NUL, at most 512 bytes; context may be `.`. |
| Command and working directory | Existing argument splitting is preserved, with at most 128 arguments and 8192 bytes per argument. Working directory remains an optional string with no new path restrictions. |
| CPU and memory | Positive safe integers in millicores and bytes. |
| GPU | Nonnegative integer count/VRAM; explicit UUIDs are nonblank, unique and match the count. |
| Hardware affinity | GPU UUIDs and CPU package require a target node. With inventory, devices/package must belong to that node and selectors must match its labels. |
| Environment, labels, selectors | Duplicate trimmed keys and values without keys are invalid; empty draft rows are allowed. Environment keys must be valid names outside the reserved `JOBDOCK_` prefix. |
| Secrets | Every added row requires a name and a valid injection mode/target. Environment targets follow the environment-name rules; file targets are safe single filenames of at most 255 bytes. |
| Registry | Optional, OCI-only in the outgoing spec; known credentials must have registry kind. Managed `jobdock://` images cannot use a registry credential. |
| Input files | Real Files, up to 1024, with safe and unique normalized relative paths, including `webkitRelativePath`. Empty runtime files are allowed. |

Limits were checked against `internal/domain/validate.go`, API secret validation,
existing request serialization and the wizard. Go counts UTF-8 bytes for string
limits; the shared build-name rule now uses the same measure while preserving
its existing message. Resource inputs reject fractions/nonfinite/unsafe integers
rather than silently rounding invalid requests at final submission.

`createNewJobSchema({ nodes, secrets })` takes read-only inventory snapshots;
there are no network calls in validation. Omitted inventory skips availability
checks, while a loaded empty list means no listed target/secret exists. Offline
nodes, allocated GPUs and insufficient current capacity do not invalidate a
request: these jobs can queue. The server remains authoritative for availability,
permissions, managed artifact identity, input digests and upload limits.

Errors retain nested field paths, including array indices, so the next migration
can attach them to `useFieldArray` rows. Blank secret rows are invalid rather than
silently removed; blank key/value rows are intentionally omitted on serialization.

## Integration boundary

At point 16, the wizard validated a snapshot of all its values at the start of the
create mutation, before build confirmation/polling or job creation. Failed
validation uses the existing error toast and preserves editable values. This
replaces the final selector-only guard and the unreachable step-2 pair check.
The existing selector warning and key/value editor hints remain presentation
feedback; the complete schema is the final submission gate.

`jobSpecFromValues` converts validated values to the unchanged API contract. It
keeps command parsing, whitespace-sensitive values and runtime input File
identities, omits form-only fields and requires a resolved managed image for
Auto/Dockerfile. Build preparation, waiting, confirmation and navigation remain
separate process logic. No API contract or backend behavior changes.

Point 17 replaces that transitional integration with one React Hook Form
instance. All controls and arrays use its resolver and field errors. Memory unit
is included as a form-only presentation value; GPU UUIDs have an explicit empty
array default, and empty optional affinity values are omitted from API output.

## Checks

From `web`:

```sh
npx vitest run src/lib/forms/new-job.test.ts src/lib/forms/build-source.test.ts src/lib/builds.test.ts
npm run build
npm run test:e2e:routes -- --grep "New Job schema|Build source"
npm run test:e2e:ui -- --grep "view /jobs/new|New Job retains"
```

35 unit checks cover boundaries, all execution modes, hardware ownership,
selector mismatch, queueable capacity, duplicate keys, secret kinds/targets,
input paths/identities, UTF-8 limits and serialization. Four production browser
cases verify invalid CPU, duplicate environment keys and incomplete secrets
produce no request, followed by successful correction/submission. Twelve
existing Auto/Dockerfile/OCI cases verify payloads and confirmation; eight wizard
baseline/retention cases verify presentation and navigation. Browser requests
are intercepted and create no real builds or jobs. Remote CI awaits a push.
One desktop retention case hit Chromium's `ERR_NO_BUFFER_SPACE`; it passed when
rerun alone. No visual references or test assertions were relaxed.
