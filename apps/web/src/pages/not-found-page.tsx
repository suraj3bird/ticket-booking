import type { ReactElement } from 'react';
import { Link } from 'react-router';

export function NotFoundPage(): ReactElement {
  return (
    <section className="panel" aria-labelledby="not-found-title">
      <h2 id="not-found-title">Page not found</h2>
      <p className="muted">The page you were looking for doesn't exist.</p>
      <Link to="/" className="button button-primary">
        Back to tickets
      </Link>
    </section>
  );
}
