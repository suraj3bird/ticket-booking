import type { ReactElement, ReactNode } from 'react';

interface AlertProps {
  tone: 'info' | 'success' | 'warning' | 'error';
  title?: string;
  children?: ReactNode;
}

export function Alert({ tone, title, children }: AlertProps): ReactElement {
  // Errors interrupt a screen reader; everything else waits its turn.
  return (
    <div className={`alert alert-${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      {title && <strong className="alert-title">{title}</strong>}
      {children && <div>{children}</div>}
    </div>
  );
}
