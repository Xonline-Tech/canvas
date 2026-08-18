import { type RefObject, useEffect, useRef } from "react";

export type FieldErrors = {
  readonly name?: string;
  readonly email?: string;
  readonly password?: string;
  readonly confirmation?: string;
  readonly token?: string;
};

type ValidationFocus = {
  readonly nameInput: RefObject<HTMLInputElement | null>;
  readonly emailInput: RefObject<HTMLInputElement | null>;
  readonly passwordInput: RefObject<HTMLInputElement | null>;
  readonly confirmationInput: RefObject<HTMLInputElement | null>;
  readonly tokenInput: RefObject<HTMLInputElement | null>;
};

export const useValidationFocus = (errors: FieldErrors): ValidationFocus => {
  const nameInput = useRef<HTMLInputElement>(null);
  const emailInput = useRef<HTMLInputElement>(null);
  const passwordInput = useRef<HTMLInputElement>(null);
  const confirmationInput = useRef<HTMLInputElement>(null);
  const tokenInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const firstInvalid = [
      errors.name === undefined ? undefined : nameInput.current,
      errors.email === undefined ? undefined : emailInput.current,
      errors.password === undefined ? undefined : passwordInput.current,
      errors.confirmation === undefined ? undefined : confirmationInput.current,
      errors.token === undefined ? undefined : tokenInput.current,
    ].find((input) => input !== undefined && input !== null);
    firstInvalid?.focus();
  }, [errors]);
  return {
    nameInput,
    emailInput,
    passwordInput,
    confirmationInput,
    tokenInput,
  };
};
