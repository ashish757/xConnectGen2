import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MathText, validateLatex, findLatexErrors } from '@xconnect/ui';

describe('MathText & LaTeX Validation', () => {
  it('renders plain text and markdown formatting', () => {
    const { container } = render(
      <MathText content="Here is **bold** text and `code snippet`." />
    );
    expect(container.textContent).toContain('Here is bold text and code snippet.');
    expect(screen.getByText('bold')).toBeDefined();
    expect(screen.getByText('code snippet')).toBeDefined();
  });

  it('renders inline math with KaTeX', () => {
    const { container } = render(
      <MathText content="Energy formula is $E = mc^2$ in physics." />
    );
    expect(container.querySelector('.katex')).not.toBeNull();
    expect(container.querySelector('.katex-mathml')).not.toBeNull();
  });

  it('renders block math with overflow container', () => {
    const { container } = render(
      <MathText content="Quadratic formula: $$\frac{-b \pm \sqrt{b^2 - 4ac}}{2a}$$" />
    );
    const blockEl = container.querySelector('.overflow-x-auto');
    expect(blockEl).not.toBeNull();
    expect(container.querySelector('.katex-display')).not.toBeNull();
  });

  it('renders chemistry equations using mhchem extension', () => {
    const { container } = render(
      <MathText content="Reaction: $\ce{2H2 + O2 -> 2H2O}$" />
    );
    expect(container.querySelector('.katex')).not.toBeNull();
    expect(container.textContent).toContain('Reaction:');
  });

  it('handles invalid math syntax gracefully without crashing', () => {
    const { container } = render(
      <MathText content="Broken math: $\frac{1}{}$ or $\begin{matrix}$." />
    );
    // Should render without throwing and display error indicator
    expect(container.textContent).toContain('Broken math:');
    const errorBadge = container.querySelector('.bg-destructive\\/10');
    expect(errorBadge).not.toBeNull();
    expect(errorBadge?.textContent).toContain('Formula error:');
  });

  it('escapes raw HTML tags to prevent XSS injection', () => {
    const { container } = render(
      <MathText content="Safe text <script>alert('xss')</script> and <img src=x onerror=alert(1)>" />
    );
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toContain("<script>alert('xss')</script>");
  });

  it('validates single latex formulas with validateLatex', () => {
    expect(validateLatex('E = mc^2').valid).toBe(true);
    expect(validateLatex('\\int_0^1 x^2 dx').valid).toBe(true);
    expect(validateLatex('\\ce{H2O}').valid).toBe(true);
    expect(validateLatex('\\invalidMacro{test}').valid).toBe(false);
  });

  it('finds latex errors across content with findLatexErrors', () => {
    const validContent = 'Formula $x^2 + y^2 = r^2$ and $$\\alpha + \\beta$$';
    expect(findLatexErrors(validContent)).toHaveLength(0);

    const brokenContent = 'Check $\\frac{1}{}$ and normal text and $$\\begin{foo}$$';
    const errors = findLatexErrors(brokenContent);
    expect(errors.length).toBeGreaterThanOrEqual(1);
    expect(errors[0].error).toBeDefined();
  });
});
