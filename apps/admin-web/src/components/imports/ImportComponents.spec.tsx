import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import {
  ImportJobStatus,
  ImportPlannedAction,
  ImportRowStatus,
  type ImportJobSummary,
  type ImportPreviewResponse,
} from '@xconnect/contracts';
import { ColumnMappingPanel } from './ColumnMappingPanel';
import { ImportSummaryAndFilterBar, type RowFilterState } from './ImportSummaryAndFilterBar';

describe('ColumnMappingPanel', () => {
  const preview: ImportPreviewResponse = {
    fileName: 'students.xlsx',
    sheets: [
      { name: 'Sheet1', rowCount: 3 },
      { name: 'BatchB', rowCount: 2 },
    ],
    selectedSheet: 'Sheet1',
    headers: ['Roll No', 'Full Name'],
    totalRows: 1,
    sampleRows: [
      { rowNumber: 2, cells: { 'Roll No': 'ADM001', 'Full Name': 'Aarav Sharma' } },
    ],
    suggestedMapping: { 'Roll No': 'admission_number', 'Full Name': 'name' },
    targetColumns: [
      { key: 'admission_number', label: 'Admission Number', required: true },
      { key: 'name', label: 'Full Name', required: true },
      { key: 'phone', label: 'Phone', required: true },
      { key: 'college_email', label: 'College Email', required: true },
      { key: 'batch_code', label: 'Batch Code', required: true },
    ],
  };

  it('renders sheet selector, mapping controls, missing required warning, and invokes onChangeMapping', () => {
    const onChangeMapping = vi.fn();
    const onSelectSheet = vi.fn();
    const onResetMapping = vi.fn();

    render(
      <ColumnMappingPanel
        preview={preview}
        columnMapping={{ 'Roll No': 'admission_number', 'Full Name': 'name' }}
        onChangeMapping={onChangeMapping}
        onResetMapping={onResetMapping}
        onSelectSheet={onSelectSheet}
      />,
    );

    expect(screen.getByText(/Column Mapping & File Preview/i)).toBeInTheDocument();
    expect(screen.getByText(/Map required field\(s\):/i)).toBeInTheDocument();

    const selects = screen.getAllByRole('combobox');
    // Sheet selector + 2 column dropdowns
    fireEvent.change(selects[0], { target: { value: 'BatchB' } });
    expect(onSelectSheet).toHaveBeenCalledWith('BatchB');

    fireEvent.change(selects[1], { target: { value: 'batch_code' } });
    expect(onChangeMapping).toHaveBeenCalledWith('Roll No', 'batch_code');
  });
});

describe('ImportSummaryAndFilterBar', () => {
  const summary: ImportJobSummary = {
    totalRows: 5,
    validRows: 3,
    errorRows: 2,
    removedRows: 0,
    insertCount: 2,
    updateCount: 1,
    missingFieldCounts: { admission_number: 2 },
    badFormatCounts: {},
    duplicateCounts: {},
    issues: [
      {
        field: 'admission_number',
        code: 'REQUIRED',
        count: 2,
        label: '2 rows have no admission_number',
      },
    ],
    availableErrorCodes: ['REQUIRED'],
    availableErrorFields: ['admission_number'],
  };

  const baseFilters: RowFilterState = {
    status: '',
    plannedAction: '',
    errorCode: '',
    errorField: '',
    search: '',
    sortBy: 'rowNumber',
    sortOrder: 'asc',
    page: 1,
    pageSize: 20,
  };

  it('renders short validation summary pills and triggers errorField filter on click', () => {
    const onChangeFilters = vi.fn();
    const onResetFilters = vi.fn();
    const onRemoveAllErrors = vi.fn();

    render(
      <ImportSummaryAndFilterBar
        jobStatus={ImportJobStatus.STAGED}
        summary={summary}
        filters={baseFilters}
        onChangeFilters={onChangeFilters}
        onResetFilters={onResetFilters}
        onRemoveAllErrors={onRemoveAllErrors}
      />,
    );

    expect(screen.getByText('2 New Insert(s)')).toBeInTheDocument();
    expect(screen.getByText('1 Update(s)')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /2 rows have no admission_number/i }));
    expect(onChangeFilters).toHaveBeenCalledWith({
      status: ImportRowStatus.ERROR,
      plannedAction: '',
      errorField: 'admission_number',
      errorCode: 'REQUIRED',
      page: 1,
    });

    fireEvent.click(screen.getByRole('button', { name: /Remove All 2 Error Row\(s\)/i }));
    expect(onRemoveAllErrors).toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /2 New Insert\(s\)/i }));
    expect(onChangeFilters).toHaveBeenCalledWith({
      status: ImportRowStatus.VALID,
      plannedAction: ImportPlannedAction.INSERT,
      page: 1,
    });
  });
});
