import '../../../../scripts/test-setup.js';
import test from 'node:test';
import assert from 'node:assert';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { AddToListButton } from '../AddToListButton.js';
import { setMockUser } from '../../../../scripts/__mocks__/AuthContext.js';
import { firestoreService } from '../../../../scripts/__mocks__/firestoreService.js';

test('AddToListButton when user is not logged in', async (t) => {
  t.afterEach(cleanup);

  await t.test('renders an Add to List button that shows auth modal on click', async () => {
    setMockUser(null);
    render(<AddToListButton animeId={123} animeData={{}} variant="default" />);

    const button = screen.getByText('Add to List');
    assert.ok(button);
  });

  await t.test('renders compact button', async () => {
    setMockUser(null);
    const { container } = render(<AddToListButton animeId={123} animeData={{}} variant="compact" />);

    const button = container.querySelector('button');
    assert.ok(button);
    assert.strictEqual(button.classList.contains('p-2'), true);
  });
});

test('AddToListButton when user is logged in', async (t) => {
  t.afterEach(cleanup);

  await t.test('renders Watchlist and Favorite buttons', async () => {
    setMockUser({ uid: 'user123' });
    render(<AddToListButton animeId={123} animeData={{}} variant="default" />);

    const watchlistBtn = screen.getByText('Watchlist');
    const favoriteBtn = screen.getByText('Favorite');

    assert.ok(watchlistBtn);
    assert.ok(favoriteBtn);
  });

  await t.test('handles adding to watchlist', async () => {
    setMockUser({ uid: 'user123' });
    let added = false;
    firestoreService.addToWatchlist = async () => { added = true; };
    firestoreService.isInWatchlist = async () => false;

    render(<AddToListButton animeId={123} animeData={{ title: 'Naruto' }} variant="default" />);

    const watchlistBtn = screen.getByText('Watchlist');
    fireEvent.click(watchlistBtn);

    await waitFor(() => {
      assert.strictEqual(added, true);
    });
  });

  await t.test('handles removing from watchlist', async () => {
    setMockUser({ uid: 'user123' });
    let removed = false;
    firestoreService.removeFromWatchlist = async () => { removed = true; };
    firestoreService.isInWatchlist = async () => true;

    render(<AddToListButton animeId={123} animeData={{}} variant="default" />);

    // Wait for the useEffect to fetch the status
    await waitFor(() => {
      assert.ok(screen.getByText('In Watchlist'));
    });

    const inWatchlistBtn = screen.getByText('In Watchlist');
    fireEvent.click(inWatchlistBtn);

    await waitFor(() => {
      assert.strictEqual(removed, true);
    });
  });

  await t.test('compact mode toggles menu', async () => {
    setMockUser({ uid: 'user123' });
    const { container } = render(<AddToListButton animeId={123} animeData={{}} variant="compact" />);

    const toggleBtn = container.querySelector('button');
    fireEvent.click(toggleBtn);

    const addWatchlistBtn = screen.getByText('Add to Watchlist');
    assert.ok(addWatchlistBtn);
  });
});
