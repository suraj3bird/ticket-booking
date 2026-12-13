import type { ReactElement } from 'react';
import { Link } from 'react-router';
import { Alert } from '../../components/alert';

export function HoldExpired(): ReactElement {
  return (
    <section className="panel" aria-labelledby="expired-title">
      <h2 id="expired-title">Your hold expired</h2>
      <Alert tone="warning">
        The time to pay ran out, so these tickets have gone back on sale.
      </Alert>
      <Link to="/" className="button button-primary">
        Start again
      </Link>
    </section>
  );
}
