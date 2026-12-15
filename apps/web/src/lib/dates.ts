const eventDate = new Intl.DateTimeFormat('en-US', { dateStyle: 'full', timeStyle: 'short' });

const shortDateTime = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

/** In the user's own time zone. */
export function formatDateTime(iso: string): string {
  return shortDateTime.format(new Date(iso));
}

export function formatEventDate(iso: string): string {
  return eventDate.format(new Date(iso));
}
