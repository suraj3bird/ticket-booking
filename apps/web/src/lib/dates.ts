const eventDate = new Intl.DateTimeFormat('en-US', { dateStyle: 'full', timeStyle: 'short' });

export function formatEventDate(iso: string): string {
  return eventDate.format(new Date(iso));
}
