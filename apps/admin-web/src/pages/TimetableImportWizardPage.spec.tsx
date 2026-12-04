import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { configureStore } from '@reduxjs/toolkit';
import authReducer from '../store/authSlice';
import { apiSlice } from '../api/apiSlice';
import { TimetableImportWizardPage } from './TimetableImportWizardPage';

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
      <MemoryRouter>{ui}</MemoryRouter>
    </Provider>,
  );
}

describe('TimetableImportWizardPage', () => {
  it('renders timetable import wizard header, sample download button, and corrected field guide', () => {
    renderWithProviders(<TimetableImportWizardPage />);

    expect(screen.getByText('Timetable Import Wizard')).toBeInTheDocument();
    expect(screen.getByText('Upload & Map Timetable Spreadsheet')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Download Sample CSV/i })).toBeInTheDocument();
    expect(screen.getByText(/1-5 or MON-FRI/i)).toBeInTheDocument();
    expect(screen.getByText(/LECTURE, THEORY, LAB/i)).toBeInTheDocument();
  });

  it('switches to import history tab', () => {
    renderWithProviders(<TimetableImportWizardPage />);

    fireEvent.click(screen.getByRole('button', { name: /Import History/i }));

    expect(screen.getByText('Previous Timetable Import Jobs')).toBeInTheDocument();
  });
});
