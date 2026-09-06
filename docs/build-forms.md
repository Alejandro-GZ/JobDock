# Build source forms (point 15)

The roadmap's fields live in two current views. `/builds/new` contains the name
and archive used for Railpack analysis; `/jobs/new` contains the source mode,
Dockerfile/context paths and OCI image/registry selection. Both now use the
[shared form pattern](forms.md) for these fields. Runtime overrides, resources,
environment, placement and input files remain for the full New Job schema and
migration in points 16 and 17.

## Validation and ownership

`web/src/lib/forms/build-source.ts` owns the schemas and complete defaults.
`newBuildSchema` validates a trimmed name of 3-120 characters and a real,
nonempty ZIP, TAR.GZ or TGZ archive. `buildSourceSchema` validates only the active
source mode: Auto uses those build rules, Dockerfile additionally requires both
paths, and OCI requires a nonblank job name and image. Registry selection is
optional. Existing request serialization still trims names, image references
and Dockerfile paths and emits the same API payloads.

The former `validateBuildSource` helper is removed; validation is centralized
in the schemas. File controls pass the selected File to React Hook Form without
assigning a controlled value to the native input. The selected filename remains
visible when switching source modes, since form values are retained. Empty or
unsupported archives produce an error associated with the archive control.

State ownership is explicit:

- React Hook Form: name, archive, source mode, context path, Dockerfile path,
  OCI image and registry credential.
- TanStack Query mutations: upload/analysis pending state and job creation
  requests. New Build awaits the mutation through `handleSubmit`; New Job
  validates its source fields before invoking the preparation mutation.
- Build and plan state: server responses, separate from editable values.
  Changing the name, source, mode or paths invalidates the previous detection.

Pending preparation disables editable controls so the response cannot apply to
an edited draft. The wizard also disables its step navigation during requests.
Preparation failures are rendered as accessible root errors, retain editable
values and permit retry without leaving a failed detection active. Field errors
focus their controls. New Build supports Enter submission and guards duplicates.

## Preserved workflow

New Build uploads and navigates to Build Detail. Railpack's detected plan still
requires explicit confirmation there; analysis does not enqueue a build.

In New Job, Auto stays on Execution after detection, offering **Use detected
plan**. Dockerfile proceeds to Resources after source preparation. Returning to
Execution preserves values and reuses the prepared build until an input changes.
**Build & Run** still confirms the managed build, waits for its result and
submits the resulting immutable image reference. OCI skips upload/confirmation
and passes the selected image and registry credential directly to job creation.
The builder-disabled fallback still selects OCI in New Job and shows the
existing unavailable presentation in New Build.

The standalone archive picker is now a visible native input, giving keyboard
users a visible focus target. The surrounding layout and existing theme tokens
remain in use. Wizard animation and mounted controls are preserved.

## Verification

Run from `web`:

```sh
npm run build
npx vitest run src/lib/forms/build-source.test.ts src/lib/builds.test.ts src/views/build-detail.test.tsx
npm run test:e2e:routes -- --grep "Build form|Build source|New Job preserves"
npm run test:e2e:ui -- --grep "view /jobs/new|New Job retains"
```

Nine unit checks cover schema boundaries, conditional requirements, archive
validation, multipart metadata and managed-image behavior. Sixteen production
browser cases cover the standalone form and Auto/Dockerfile/OCI in both device
sizes and themes: validation, failed upload/retry, pending controls, mode/value
retention, stale-plan invalidation, explicit confirmation and submitted payloads.
Axe checks cover the standalone error state and the wizard Execution panel.
Eight existing motion cases and eight visual/step-retention baseline cases check
the surrounding wizard. API requests are intercepted; no real build or job is
created. Production build includes TypeScript and the standalone report build.

The first browser run found an incorrect test selector for the semantic
Execution region; using its actual section element fixes the audit context.
The visual check also caught a missing footer gap from a display-contents
fieldset; a normal fieldset preserves the original spacing. The Execution audit
waits for the panel's opacity and height to settle after Back, avoiding contrast
measurements during the entrance animation. No accessibility rules or screenshot
references are disabled or updated.
