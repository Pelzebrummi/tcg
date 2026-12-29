import { render, screen } from '@testing-library/react';
import { Component, type ReactNode, Suspense } from 'react';
import { expect, test, vi } from 'vitest';
import { type Route, RouteScreen, route } from './routes.tsx';

class Catch extends Component<{ children: ReactNode; onFail: () => void }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch() {
    this.props.onFail();
  }
  override render() {
    return this.state.failed ? 'nicht geöffnet' : this.props.children;
  }
}
const visit = (entry: Route) =>
  render(
    <Catch onFail={entry.renew}>
      <Suspense>
        <RouteScreen route={entry} params={{}} />
      </Suspense>
    </Catch>,
  );

test('a screen that could not be fetched is fetched again when one comes back to it', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const open = vi.fn(async () => ({ default: () => <p>Meine Karten</p> }));
  open.mockRejectedValueOnce(new TypeError('Failed to fetch'));
  const entry = route('/sammlung', '/sammlung', open);
  visit(entry);
  expect(await screen.findByText('nicht geöffnet')).toBeTruthy();
  // Not again by itself, without a connection that would never end.
  expect(open).toHaveBeenCalledTimes(1);
  visit(entry);
  expect(await screen.findByText('Meine Karten')).toBeTruthy();
  vi.restoreAllMocks();
});
