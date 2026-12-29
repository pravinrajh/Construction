import type { ReactNode } from 'react';

type AuthFieldProps = {
  id: string;
  label: string;
  error?: string | undefined;
  hint?: ReactNode;
  children: ReactNode;
};

/** Label, input and message for the signed-out pages. The input must use the same `id`. */
export function AuthField({ id, label, error, hint, children }: AuthFieldProps) {
  return (
    <div className="auth-field">
      <label htmlFor={id}>{label}</label>
      {children}
      {error ? (
        <span className="auth-field-error" role="alert">
          {error}
        </span>
      ) : hint ? (
        <span className="auth-field-hint">{hint}</span>
      ) : null}
    </div>
  );
}

export function AuthHeading({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="auth-heading">
      <h1>{title}</h1>
      {children ? <p>{children}</p> : null}
    </header>
  );
}
