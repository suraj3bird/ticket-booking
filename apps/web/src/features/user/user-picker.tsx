import type { ReactElement } from 'react';
import { useNavigate } from 'react-router';
import { USERS, useUser, type UserId } from './user-context';

export function UserPicker(): ReactElement {
  const { userId, setUserId } = useUser();
  const navigate = useNavigate();

  function handleChange(next: UserId): void {
    setUserId(next);
    // Bookings belong to one user, so a switch starts over from the ticket list.
    navigate('/');
  }

  return (
    <label className="user-picker">
      Signed in as
      <select value={userId} onChange={(e) => handleChange(e.target.value as UserId)}>
        {USERS.map((user) => (
          <option key={user} value={user}>
            {user}
          </option>
        ))}
      </select>
    </label>
  );
}
