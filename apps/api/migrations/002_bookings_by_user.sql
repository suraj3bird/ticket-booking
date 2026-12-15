-- Serves "my bookings": a user's bookings, newest first.
CREATE INDEX bookings_user_created_idx ON bookings (user_id, created_at DESC);
