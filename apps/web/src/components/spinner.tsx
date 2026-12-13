import type { ReactElement } from 'react';

export function Spinner({ label = 'Loading' }: { label?: string }): ReactElement {
  return <span className="spinner" role="status" aria-label={label} />;
}
