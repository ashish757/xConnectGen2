import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import authReducer from '../store/authSlice';
import { apiSlice } from '../api/apiSlice';
import { ImportWizardPage } from './ImportWizardPage';

function renderWithProviders(ui: React.ReactElement) {
  const store = configureStore({
    reducer: {
      auth: authReducer,
      [apiSlice.reducerPath]: apiSlice.reducer,
    },
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware().concat(apiSlice.middleware),
  });

  return render(
    <Provider store={store}>
      {ui}
    </Provider>,
  );
}

describe('ImportWizardPage', () => {
  it('renders bulk import wizard header and target entity selection', () => {
    renderWithProviders(<ImportWizardPage />);

    expect(screen.getByText('Bulk Roster Import Wizard')).toBeInTheDocument();
    expect(screen.getByText('Students Roster')).toBeInTheDocument();
    expect(screen.getByText('Faculty Members')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Download Student Template/i })).toBeInTheDocument();
    expect(screen.getByText(/Click to select or drag and drop file/i)).toBeInTheDocument();
  });

  it('switches to job history tab', () => {
    renderWithProviders(<ImportWizardPage />);

    fireEvent.click(screen.getByRole('button', { name: /Job History/i }));

    expect(screen.getByText('Past Import Jobs')).toBeInTheDocument();
  });
});
