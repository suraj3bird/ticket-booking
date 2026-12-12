import type { ReactElement } from 'react';
import { Route, Routes } from 'react-router';

export function App(): ReactElement {
  return (
    <main className="container">
      <h1>Concert Tickets</h1>
      <Routes>
        <Route path="/" element={<p>Tickets coming soon.</p>} />
        <Route path="*" element={<p>Page not found.</p>} />
      </Routes>
    </main>
  );
}
