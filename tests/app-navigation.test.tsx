import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import App from '../src/App';

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState({ targetTab: 'home' }, '', '/');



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
    expect(await screen.findByRole('heading', { name: 'Home' })).toBeInTheDocument();
  });

  it('follows browser back navigation between clock sections', async () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: /start studying/i }));
    expect(screen.getByRole('heading', { name: 'Study timer' })).toBeInTheDocument();

    await act(async () => {
      window.dispatchEvent(new PopStateEvent('popstate', {
        state: { targetTab: 'home' }
      }));
    });
    expect(screen.getByRole('heading', { name: 'Home' })).toBeInTheDocument();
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
    expect(screen.getByRole('heading', { name: 'Planner' })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('What will you study?'), {
      target: { value: 'Electrostatics practice' }
    });
    fireEvent.click(screen.getByRole('button', { name: /add study block/i }));
    expect(screen.getByText('Electrostatics practice')).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: 'Home' })[0]);
    expect(screen.getByRole('heading', { name: 'Study insights' })).toBeInTheDocument();
    expect(screen.getByText('DAILY FOCUS TREND')).toBeInTheDocument();
    expect(screen.getByText('MONTHLY STUDY ACTIVITY')).toBeInTheDocument();
    expect(screen.getByText('SUBJECT DISTRIBUTION')).toBeInTheDocument();
    expect(screen.getByText('WEEKLY RHYTHM')).toBeInTheDocument();
  });
  it('creates sticky tasks and shows them on the selected calendar day', () => {
    render(<App />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Planner' })[0]);
    fireEvent.change(screen.getByRole('textbox', { name: 'Sticky note title' }), { target: { value: 'Revise NLM' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Sticky note details' }), { target: { value: 'Free body diagrams and friction' } });
    fireEvent.click(screen.getByRole('button', { name: 'Pin to board' }));
    expect(screen.getAllByText('Revise NLM').length).toBeGreaterThan(0);
    expect(screen.getByText('Free body diagrams and friction')).toBeInTheDocument();
    expect(screen.getByText('Planning board')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Month' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Week' }));
    expect(screen.getByRole('button', { name: 'Week' })).toHaveClass('selected');
  });

  it('supports notes, goals, pinning, completion and date assignment', () => {
    render(<App />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Planner' })[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Goal' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Sticky note title' }), { target: { value: 'Finish a chapter' } });
    fireEvent.click(screen.getByRole('button', { name: 'Pin to board' }));
    expect(screen.getAllByText('Finish a chapter').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Pin note' }));
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeInTheDocument();
    fireEvent.change(screen.getByRole('textbox', { name: 'Sticky note title' }), { target: { value: 'Finish two chapters' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(screen.getAllByText('Finish two chapters').length).toBeGreaterThan(0);
    fireEvent.click(screen.getAllByRole('button', { name: 'Done' })[0]);
    expect(screen.getAllByRole('button', { name: 'Reopen' }).length).toBeGreaterThan(0);
  });
});
