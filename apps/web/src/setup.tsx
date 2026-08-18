import {
  type FormEvent,
  type ReactElement,
  useEffect,
  useId,
  useState,
} from "react";
import { z } from "zod";
import { type FieldErrors, useValidationFocus } from "./setup-focus";

type SetupState = "loading" | "available" | "unavailable" | "success";
type MutableFieldErrors = {
  name?: string;
  email?: string;
  password?: string;
  confirmation?: string;
  token?: string;
};

const apiOrigin = (): string => {
  const { VITE_API_ORIGIN: configuredOrigin } = import.meta.env;
  return configuredOrigin ?? window.location.origin;
};
const setupStatusSchema = z.object({ available: z.boolean() });

const requestJson = async (
  path: string,
  init?: RequestInit,
): Promise<Response> =>
  fetch(`${apiOrigin()}${path}`, {
    credentials: "include",
    ...init,
  });

export const SetupRoute = (): ReactElement => {
  const formId = useId();
  const ids = {
    title: `${formId}-title`,
    name: `${formId}-name`,
    email: `${formId}-email`,
    password: `${formId}-password`,
    confirmation: `${formId}-confirmation`,
    token: `${formId}-token`,
  } as const;
  const [state, setState] = useState<SetupState>("loading");
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState("");
  const {
    nameInput,
    emailInput,
    passwordInput,
    confirmationInput,
    tokenInput,
  } = useValidationFocus(errors);

  useEffect(() => {
    void requestJson("/api/setup/status")
      .then(async (response) => {
        if (!response.ok) {
          setState("unavailable");
          return;
        }
        const body = setupStatusSchema.safeParse(await response.json());
        setState(
          body.success && body.data.available ? "available" : "unavailable",
        );
      })
      .catch(() => setState("unavailable"));
  }, []);

  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setErrors({});
    setMessage("");
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name") ?? "").trim();
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    const confirmation = String(form.get("confirmation") ?? "");
    const token = String(form.get("token") ?? "");
    const nextErrors: MutableFieldErrors = {};
    if (name.length === 0) nextErrors.name = "Enter your name.";
    if (!email.includes("@")) nextErrors.email = "Enter a valid email address.";
    if (password.length < 12)
      nextErrors.password = "Use at least 12 characters.";
    if (password !== confirmation)
      nextErrors.confirmation = "Passwords must match.";
    if (token.length < 32) nextErrors.token = "Enter the setup token.";
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }
    setBusy(true);
    try {
      const response = await requestJson("/api/setup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name, email, password, token }),
      });
      if (response.ok) {
        setState("success");
        return;
      }
      setMessage(
        "Setup could not be completed. Check the details and try again.",
      );
    } catch {
      setMessage(
        "Setup could not be completed. Check your connection and try again.",
      );
    } finally {
      setBusy(false);
    }
  };

  if (state === "loading")
    return (
      <main className="setup-shell">
        <output>Checking setup availability.</output>
      </main>
    );
  if (state === "unavailable")
    return (
      <main className="setup-shell">
        <section className="setup-panel">
          <p className="eyebrow">Canvas workspace</p>
          <h1>Setup is unavailable</h1>
          <p className="supporting">
            This workspace has already been initialized or the setup window has
            expired.
          </p>
        </section>
      </main>
    );
  if (state === "success")
    return (
      <main className="setup-shell">
        <section className="setup-panel" aria-live="polite">
          <p className="eyebrow">Canvas workspace</p>
          <h1>Workspace initialized</h1>
          <p className="supporting">
            Your administrator account is ready. You can continue to the
            workspace.
          </p>
        </section>
      </main>
    );
  return (
    <main className="setup-shell">
      <section className="setup-panel" aria-labelledby={ids.title}>
        <p className="eyebrow">Canvas workspace</p>
        <h1 id={ids.title}>Create the first administrator</h1>
        <p className="supporting">
          Set the local identity that will control this private workspace.
        </p>
        <form onSubmit={submit} noValidate>
          <label htmlFor={ids.name}>Name</label>
          <input
            ref={nameInput}
            id={ids.name}
            name="name"
            autoComplete="name"
            aria-invalid={errors.name !== undefined}
            aria-describedby={errors.name ? `${ids.name}-error` : undefined}
          />
          {errors.name && (
            <p id={`${ids.name}-error`} className="field-error" role="alert">
              {errors.name}
            </p>
          )}
          <label htmlFor={ids.email}>Email</label>
          <input
            ref={emailInput}
            id={ids.email}
            name="email"
            type="email"
            autoComplete="email"
            aria-invalid={errors.email !== undefined}
            aria-describedby={errors.email ? `${ids.email}-error` : undefined}
          />
          {errors.email && (
            <p id={`${ids.email}-error`} className="field-error" role="alert">
              {errors.email}
            </p>
          )}
          <label htmlFor={ids.password}>Password</label>
          <input
            ref={passwordInput}
            id={ids.password}
            name="password"
            type="password"
            autoComplete="new-password"
            aria-invalid={errors.password !== undefined}
            aria-describedby={
              errors.password ? `${ids.password}-error` : undefined
            }
          />
          {errors.password && (
            <p
              id={`${ids.password}-error`}
              className="field-error"
              role="alert"
            >
              {errors.password}
            </p>
          )}
          <label htmlFor={ids.confirmation}>Confirm password</label>
          <input
            ref={confirmationInput}
            id={ids.confirmation}
            name="confirmation"
            type="password"
            autoComplete="new-password"
            aria-invalid={errors.confirmation !== undefined}
            aria-describedby={
              errors.confirmation ? `${ids.confirmation}-error` : undefined
            }
          />
          {errors.confirmation && (
            <p
              id={`${ids.confirmation}-error`}
              className="field-error"
              role="alert"
            >
              {errors.confirmation}
            </p>
          )}
          <label htmlFor={ids.token}>Setup token</label>
          <input
            ref={tokenInput}
            id={ids.token}
            name="token"
            type="password"
            autoComplete="off"
            aria-invalid={errors.token !== undefined}
            aria-describedby={errors.token ? `${ids.token}-error` : undefined}
          />
          {errors.token && (
            <p id={`${ids.token}-error`} className="field-error" role="alert">
              {errors.token}
            </p>
          )}
          {message && (
            <p className="form-error" role="alert">
              {message}
            </p>
          )}
          <button type="submit" disabled={busy}>
            {busy ? "Initializing..." : "Initialize workspace"}
          </button>
        </form>
      </section>
    </main>
  );
};
