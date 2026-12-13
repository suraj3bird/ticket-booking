import { createContext, useContext, useState, type ReactElement, type ReactNode } from 'react';

// Mock users. The API takes any x-user-id; a fixed list keeps the demo simple.
export const USERS = ['alice', 'bob', 'carol'] as const;
export type UserId = (typeof USERS)[number];

const STORAGE_KEY = 'ticket-booking.user';

function readStoredUser(): UserId {
  const stored = localStorage.getItem(STORAGE_KEY);
  return USERS.find((user) => user === stored) ?? USERS[0];
}

interface UserContextValue {
  userId: UserId;
  setUserId: (userId: UserId) => void;
}

const UserContext = createContext<UserContextValue | undefined>(undefined);

export function UserProvider({ children }: { children: ReactNode }): ReactElement {
  const [userId, setUserIdState] = useState<UserId>(readStoredUser);

  function setUserId(next: UserId): void {
    localStorage.setItem(STORAGE_KEY, next);
    setUserIdState(next);
  }

  return <UserContext value={{ userId, setUserId }}>{children}</UserContext>;
}

export function useUser(): UserContextValue {
  const value = useContext(UserContext);
  if (!value) throw new Error('useUser must be used inside UserProvider');
  return value;
}
