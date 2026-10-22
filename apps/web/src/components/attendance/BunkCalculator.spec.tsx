import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { BunkCalculator, calculateBunkMargin } from './BunkCalculator';

describe('calculateBunkMargin', () => {
  it('calculates safe bunk count when attendance is above target', () => {
    // 18 present out of 20 total, target 75%
    // 18 / 0.75 - 20 = 24 - 20 = 4 safe bunks
    const result = calculateBunkMargin(18, 20, 75);
    expect(result.canBunk).toBe(true);
    expect(result.bunkCount).toBe(4);
    expect(result.requiredCount).toBe(0);
    expect(result.statusMessage).toContain('safely skip 4 upcoming lectures');
  });

  it('calculates required consecutive lectures when attendance is below target', () => {
    // 12 present out of 18 total (66.7%), target 75%
    // (0.75 * 18 - 12) / (1 - 0.75) = (13.5 - 12) / 0.25 = 6 lectures needed
    const result = calculateBunkMargin(12, 18, 75);
    expect(result.canBunk).toBe(false);
    expect(result.bunkCount).toBe(0);
    expect(result.requiredCount).toBe(6);
    expect(result.statusMessage).toContain('attend the next 6 consecutive lectures');
  });

  it('detects boundary when exactly at target', () => {
    // 15 present out of 20 total = 75%, target 75%
    const result = calculateBunkMargin(15, 20, 75);
    expect(result.canBunk).toBe(true);
    expect(result.bunkCount).toBe(0);
    expect(result.statusMessage).toContain('boundary');
  });
});

describe('BunkCalculator Component', () => {
  const mockSubjects = [
    {
      subjectCode: 'CS101',
      subjectName: 'Computer Architecture',
      present: 18,
      totalCounted: 20,
      percentage: 90,
    },
    {
      subjectCode: 'CS102',
      subjectName: 'Discrete Structures',
      present: 12,
      totalCounted: 18,
      percentage: 66.7,
    },
  ];

  it('renders overall status, target slider, and per-subject breakdown', () => {
    render(
      <BunkCalculator
        overallPresent={30}
        overallTotal={38}
        policyMinimum={75}
        subjects={mockSubjects}
      />
    );

    expect(screen.getByText('Attendance & Bunk Margin Planner')).toBeInTheDocument();
    expect(screen.getByText('Bunk Calculator')).toBeInTheDocument();
    expect(screen.getByLabelText('Target Attendance Percentage Slider')).toBeInTheDocument();

    // Overall 30/38 = 78.9% >= 75%
    expect(screen.getByText('Surplus Available')).toBeInTheDocument();

    // Check subjects
    expect(screen.getByText('Computer Architecture')).toBeInTheDocument();
    expect(screen.getByText('Discrete Structures')).toBeInTheDocument();
  });

  it('updates margin dynamically when slider target changes', () => {
    render(
      <BunkCalculator
        overallPresent={30}
        overallTotal={38}
        policyMinimum={75}
        subjects={mockSubjects}
      />
    );

    const slider = screen.getByLabelText('Target Attendance Percentage Slider');
    // Change target to 85%
    fireEvent.change(slider, { target: { value: '85' } });

    // 30/38 = 78.9% is below 85% target
    expect(screen.getByText('Deficit / Shortage')).toBeInTheDocument();
    expect(screen.getByText(/Must attend next/i)).toBeInTheDocument();
  });
});
