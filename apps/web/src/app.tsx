import type { ReactElement } from 'react';
import { Link, NavLink, Route, Routes } from 'react-router';
import { useUser } from './features/user/user-context';
import { UserPicker } from './features/user/user-picker';
import { BookingPage } from './pages/booking-page';
import { HomePage } from './pages/home-page';
import { MyBookingsPage } from './pages/my-bookings-page';
import { NotFoundPage } from './pages/not-found-page';

export function App(): ReactElement {
  const { userId } = useUser();
  return (
    <>
      <header className="site-header">
        <div className="container header-row">
          <Link to="/" className="brand">
            Concert Tickets
          </Link>
          <nav className="header-nav" aria-label="Main">
            <NavLink to="/" end>
              Tickets
            </NavLink>
            <NavLink to="/bookings">My bookings</NavLink>
            <UserPicker />
          </nav>
        </div>
      </header>
      <main className="container">
        <Routes>
          {/* Keyed by user, so switching user starts with an empty cart. */}
          <Route path="/" element={<HomePage key={userId} />} />
          <Route path="/bookings" element={<MyBookingsPage key={userId} />} />
          <Route path="/bookings/:bookingId" element={<BookingPage key={userId} />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </main>
    </>
  );
}
