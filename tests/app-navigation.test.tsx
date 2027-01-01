import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import App from '../src/App';

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState({ targetTab: 'overview' }, '', '/');
});

afterEach(() => {
  cleanup();
});

describe('clock navigation', () => {
  it('opens the study timer and returns with the visible back control', () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: /start studying/i }));
    expect(screen.getByRole('heading', { name: 'Study timer' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('heading', { name: 'Clock' })).toBeInTheDocument();
  });

  it('follows browser back navigation between clock sections', () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: /start studying/i }));
    expect(screen.getByRole('heading', { name: 'Study timer' })).toBeInTheDocument();

    window.dispatchEvent(new PopStateEvent('popstate', {
      state: { targetTab: 'overview' }
    }));
    expect(screen.getByRole('heading', { name: 'Clock' })).toBeInTheDocument();
  });

  it('exposes timer, interval, and stopwatch modes', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /start studying/i }));

    expect(screen.getByRole('button', { name: 'Timer' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Intervals' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Stopwatch' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Intervals' }));
    expect(screen.getByText('INTERVAL PLAN')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '12 / 3 Short blocks' })).toBeInTheDocument();
  });
});
