# Schema-based forms

Point 13 introduces React Hook Form 7.87.0, Zod 4.5.4 and
`@hookform/resolvers` 5.9.1. The small Create user dialog in
`web/src/views/users.tsx` is the working pilot. Point 14 migrates Login using
the same field, schema and mutation pattern.

## Shared pattern

1. Define a schema and complete defaults in `web/src/lib/forms/`.
2. Initialize `useForm` with `zodResolver` and those defaults.
3. Compose a native form with the local shadcn-style `FormField` and `Field`
   primitives, existing Inputs and Buttons.
4. Call the existing TanStack Query mutation from an awaited submit callback.
5. Keep values on failure; reset and invalidate the relevant query on success.

```tsx
const form = useForm<z.input<typeof schema>, unknown, z.output<typeof schema>>({
  resolver: zodResolver(schema, undefined, { mode: "sync" }),
  defaultValues,
});

<form noValidate onSubmit={form.handleSubmit(submit)}>
  <FormField control={form.control} name="username" label="Username">
    {field => <Input {...field} autoComplete="username" required />}
  </FormField>
  <FieldError>{form.formState.errors.root?.server?.message}</FieldError>
  <Button type="submit" disabled={form.formState.isSubmitting}>Save</Button>
</form>
```

`FormField` uses `useController` and supplies the control name, value, change/
blur handlers, ref, stable ID and ARIA error/description references. Forward all
of them to the actual focusable control. It renders its associated label,
optional description and error alert. Adapt checkbox `value` to `checked`, or
Radix `onChange` to `onValueChange`, while preserving the ref and ARIA props.
No separate provider is required: each field receives the typed form control.

## Validation and server errors

Use synchronous schemas and resolver mode `sync` for local validation. The
default validation mode checks on submit and revalidates failing controls on
change; the forwarded ref enables focus on the first invalid field. Use
`noValidate` so browser bubbles do not compete with the accessible field errors.
Cross-field rules belong in `superRefine` with an explicit field path. Schemas
with async refinements must use the resolver's async mode instead.

Use distinct `z.input` and `z.output` types when transforming values, so the
mutation receives parsed output rather than raw input. The pilot trims the
username but never trims the password. Its UTF-8 byte length checks match the
existing Go API (username 3-64 bytes, password at least 12 bytes), including the
API's existing error wording. Client validation does not replace server checks.

Await `mutateAsync` inside `try/catch`, clear `root` errors on the next valid
attempt and call `setServerFormError`. Supply an explicit map of known API error
codes to field names; unknown API codes, conflicts and network failures belong
to `root.server`. Render that root error inside the form. Preserve values for
retry and avoid duplicating inline errors in a toast. Success can use a toast.

Use `formState.isSubmitting` for the full awaited request, disable the submit
button and fieldset, set `aria-busy` and guard repeated submissions. The pilot
also prevents closing the dialog during its request. After success, reset to
defaults, close the dialog and invalidate the users query. Cancelling resets
values and errors; reopening starts clean and focuses Username.

## Defaults, conditional fields and arrays

- Provide complete defaults (`""`, `false`, empty arrays or domain defaults),
  never undefined controlled values. Use `reset(newDefaults)` when intentionally
  switching the edited entity or finishing/cancelling; do not reset on every
  query refresh and overwrite an active draft. Passwords are never persisted.
- Read conditional state with `useWatch`. Keep `shouldUnregister: false` when
  hidden fields should retain their values. Make conditional validation explicit
  in the schema and omit irrelevant values from the outgoing payload as needed.
  For fields that must be discarded, unregister/reset them and make their
  absence valid in the schema. Hiding a field alone does not change validation.
- Use `useFieldArray` with a schema array and `field.id` as the React key.
  Register paths such as `labels.${index}.key`; use append/remove/move rather
  than manually shifting registrations. Supply complete values when appending.
  Give row controls meaningful labels and non-submit buttons explicit
  `type="button"`.

## Login (point 14)

`web/src/lib/forms/login.ts` defines complete empty defaults, a nonblank username
and a nonempty password. Login preserves the exact credentials, including spaces,
and does not apply account creation length restrictions. The backend looks up
the supplied username verbatim. A password consisting of spaces is therefore
sent unchanged to the server rather than silently transformed.

`web/src/views/login.tsx` has no manual form state. It uses the shared resolver,
FormField, FieldError and server-error helper. Invalid credentials, rate limits
and session failures remain global errors, preserving values for retry. The
awaited mutation and subsequent authenticated-user refresh keep the form busy;
controls are disabled and repeated submissions are guarded. Username autofocus,
password-manager autocomplete, native Tab order and Enter submission remain.

App loads Login lazily only for unauthenticated sessions, with the existing
loading presentation exposed as a status. This keeps the form dependencies out
of the authenticated entry path. Successful login refreshes `me` and opens the
original requested route without storing credentials in browser storage.

Two schema tests check required fields and exact credential preservation. Four
production browser cases (desktop/mobile, both themes) check keyboard/focus,
validation without requests, pending/duplicate prevention, 401/429/500 failures,
retry and successful entry to the original route. Axe audits cover field and
server errors; screenshots record the initial and server-error layouts. Requests
are intercepted, so the tests do not sign into a real account.

```sh
npx vitest run src/lib/forms/login.test.ts src/components/ui/form.test.tsx src/App.test.ts
npm run test:e2e:routes -- --grep "Login form|Create user form|routes"
```

## Verification

- Five Vitest checks cover schema boundaries, whitespace, UTF-8 and server error
  mapping, plus a composed form with conditional value retention, dynamic array
  removal/error association and transformed submission output.
- Four production Playwright cases cover desktop/mobile and light/dark:
  autofocus, invalid submit without a request, ARIA errors, Enter, pending state,
  duplicate prevention, server failure/retry, payload, query refresh, reset and
  focus restoration. Axe checks both validation and server-error states.
- Four existing Users visual baseline cases pass without reference changes.
- Production/report build and TypeScript lint pass.

Run from `web`:

```sh
npm run lint
npm run build
npx vitest run src/components/ui/form.test.tsx src/lib/forms/create-user.test.ts
npm run test:e2e:routes -- --grep "Create user form"
npm run test:e2e:ui -- --grep "view /users"
```

The browser tests intercept API requests and create no real accounts. They run
as part of the existing route suite in CI. Remote CI is pending a push.

References: [shadcn React Hook Form](https://ui.shadcn.com/docs/forms/react-hook-form),
[resolver integration and output types](https://github.com/react-hook-form/resolvers),
[Zod parsing](https://zod.dev/basics). The local primitives compose JobDock's
existing label and theme tokens; they add no second component framework.
