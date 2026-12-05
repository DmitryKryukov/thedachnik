import { ReactNode } from 'react';

interface FormFieldProps {
  label?: string;
  error?: string;
  /** div — когда внутри несколько контролов (лейбл ассоциируется только с одним). */
  as?: 'label' | 'div';
  children: ReactNode;
}

export function FormField({ label, error, as = 'label', children }: FormFieldProps) {
  const Tag = as;
  return (
    <Tag className="form-field">
      {label && <span className="form-field__label">{label}</span>}
      {children}
      {error && <span className="form-field__error">{error}</span>}
    </Tag>
  );
}