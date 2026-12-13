import { DEFAULT_EVENT_ID } from '@ticket-booking/shared';
import type { TierAvailability } from '@ticket-booking/shared';
import type { ReactElement, ReactNode } from 'react';
import { Alert } from '../../components/alert';
import { Button } from '../../components/button';
import { Spinner } from '../../components/spinner';
import { formatEventDate } from '../../lib/dates';
import { TierCard } from './tier-card';
import { useTiers } from './use-tiers';

interface TierListProps {
  /** Cart controls shown on each card. */
  renderActions?: (tier: TierAvailability) => ReactNode;
}

export function TierList({ renderActions }: TierListProps): ReactElement {
  const { data, error, isPending, isFetching, refetch } = useTiers(DEFAULT_EVENT_ID);

  if (isPending) {
    return (
      <div className="centered">
        <Spinner label="Loading tickets" />
      </div>
    );
  }

  if (!data) {
    return (
      <Alert tone="error" title="Couldn't load tickets">
        <p>{error?.message}</p>
        <Button variant="secondary" loading={isFetching} onClick={() => void refetch()}>
          Try again
        </Button>
      </Alert>
    );
  }

  return (
    <section aria-labelledby="event-name">
      <h2 id="event-name">{data.event.name}</h2>
      <p className="muted">{formatEventDate(data.event.startsAt)}</p>

      {/* Keep showing the last known counts if a background refresh fails. */}
      {error && (
        <Alert tone="warning">Availability may be out of date. Retrying in a few seconds.</Alert>
      )}

      {data.tiers.length === 0 ? (
        <Alert tone="info">No tickets are on sale for this event yet.</Alert>
      ) : (
        <ul className="tier-list">
          {data.tiers.map((tier) => (
            <TierCard key={tier.code} tier={tier}>
              {renderActions?.(tier)}
            </TierCard>
          ))}
        </ul>
      )}
    </section>
  );
}
