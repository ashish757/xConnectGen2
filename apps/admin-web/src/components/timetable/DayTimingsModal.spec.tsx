import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import authReducer from '../../store/authSlice';
import { apiSlice } from '../../api/apiSlice';
import { DayTimingsModal } from './DayTimingsModal';

function renderWithProviders(ui: React.ReactElement) {
  const store = configureStore({
    reducer: {
      auth: authReducer,
      [apiSlice.reducerPath]: apiSlice.reducer,
    },
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware().concat(apiSlice.middleware),
  });

  return render(<Provider store={store}>{ui}</Provider>);
}

describe('DayTimingsModal', () => {
  it('does not render when isOpen is false', () => {
    const onClose = vi.fn();
    renderWithProviders(<DayTimingsModal isOpen={false} onClose={onClose} />);

    expect(screen.queryByText('College Day Timings')).not.toBeInTheDocument();
  });

  it('renders all day timing settings when open', () => {
    const onClose = vi.fn();
    renderWithProviders(<DayTimingsModal isOpen={true} onClose={onClose} />);

    expect(screen.getByText('College Day Timings')).toBeInTheDocument();
    expect(screen.getByText('First Lecture Start')).toBeInTheDocument();
    expect(screen.getByText('Lecture Duration (mins)')).toBeInTheDocument();
    expect(screen.getByText('Morning Break (mins)')).toBeInTheDocument();
    expect(screen.getByText('Lunch Break Duration (mins)')).toBeInTheDocument();
    expect(screen.getByText('Lectures per Day')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Save Day Timings/i })).toBeInTheDocument();
  });
});
