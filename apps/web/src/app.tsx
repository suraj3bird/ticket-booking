import type { ReactElement } from 'react';
import { Link, Route, Routes } from 'react-router';
import { TierList } from './features/catalog/tier-list';
import { UserPicker } from './features/user/user-picker';

export function App(): ReactElement {
  return (
    <>
      <header className="site-header">
        <div className="container header-row">
          <Link to="/" className="brand">
            Concert Tickets
          </Link>
          <UserPicker />
        </div>
      </header>
      <main className="container">
        <Routes>
          <Route path="/" element={<TierList />} />
          <Route path="*" element={<p>Page not found.</p>} />
        </Routes>
      </main>
    </>
  );
}
