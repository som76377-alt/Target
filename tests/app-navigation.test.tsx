import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import App from '../src/App';

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState({ targetTab: 'overview' }, '', '/');
});

afterEach(() => {
  cleanup();
});

describe('clock navigation', () => {
  it('opens the study timer and returns with the visible back control', async () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: /start studying/i }));
    expect(screen.getByRole('heading', { name: 'Study timer' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(await screen.findByRole('heading', { name: 'Clock' })).toBeInTheDocument();
  });

  it('follows browser back navigation between clock sections', async () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: /start studying/i }));
    expect(screen.getByRole('heading', { name: 'Study timer' })).toBeInTheDocument();

    await act(async () => {
      window.dispatchEvent(new PopStateEvent('popstate', {
        state: { targetTab: 'overview' }
      }));
    });
    expect(screen.getByRole('heading', { name: 'Clock' })).toBeInTheDocument();
  });

  it('exposes timer, interval, flowtime, and stopwatch modes', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /start studying/i }));

    const modes = within(screen.getByRole('group', { name: 'Clock mode' }));
    expect(modes.getByRole('button', { name: 'Timer' })).toBeInTheDocument();
    expect(modes.getByRole('button', { name: 'Intervals' })).toBeInTheDocument();
    expect(modes.getByRole('button', { name: 'Stopwatch' })).toBeInTheDocument();
    expect(modes.getByRole('button', { name: 'Flowtime' })).toBeInTheDocument();

    fireEvent.click(modes.getByRole('button', { name: 'Intervals' }));
    expect(screen.getByText('INTERVAL PLAN')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /12 \/ 3/ })).toBeInTheDocument();
  });
});

describe('study schedule and insights', () => {
  it('creates an offline study block and keeps insights on home', () => {
    render(<App />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Planner' })[0]);
    expect(screen.getByRole('heading', { name: 'Schedule' })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('What will you study?'), {
      target: { value: 'Electrostatics practice' }
    });
    fireEvent.click(screen.getByRole('button', { name: /add to schedule/i }));
    expect(screen.getByText('Electrostatics practice')).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: 'Study insights' })[0]);
    expect(screen.getByRole('heading', { name: 'Insights' })).toBeInTheDocument();
    expect(screen.getByText('DAILY FOCUS TREND')).toBeInTheDocument();
    expect(screen.getByText('MONTHLY STUDY ACTIVITY')).toBeInTheDocument();
    expect(screen.getByText('SUBJECT DISTRIBUTION')).toBeInTheDocument();
    expect(screen.getByText('WEEKLY RHYTHM')).toBeInTheDocument();
  });
});
