import { useState } from 'react';
import { Button, MathText, validateLatex } from '@xconnect/ui';
import {
  Sparkles,
  X,
  AlertCircle,
  CheckCircle2,
  HelpCircle,
} from 'lucide-react';

export interface VisualFormulaModalProps {
  isOpen: boolean;
  onClose: () => void;
  onInsert: (latexSnippet: string) => void;
  initialLatex?: string;
}

interface TemplatePreset {
  name: string;
  category: string;
  latex: string;
  description: string;
}

const TEMPLATES: TemplatePreset[] = [
  {
    name: 'Fraction',
    category: 'Basic',
    latex: '\\frac{a}{b}',
    description: 'Numerator over denominator',
  },
  {
    name: 'Power / Superscript',
    category: 'Basic',
    latex: 'x^{n}',
    description: 'Base raised to power',
  },
  {
    name: 'Subscript',
    category: 'Basic',
    latex: 'x_{i}',
    description: 'Index or subscript',
  },
  {
    name: 'Square Root',
    category: 'Basic',
    latex: '\\sqrt{x}',
    description: 'Square root of expression',
  },
  {
    name: 'N-th Root',
    category: 'Basic',
    latex: '\\sqrt[n]{x}',
    description: 'N-th root of expression',
  },
  {
    name: 'Definite Integral',
    category: 'Calculus',
    latex: '\\int_{a}^{b} f(x)\\,dx',
    description: 'Integral from a to b',
  },
  {
    name: 'Limit',
    category: 'Calculus',
    latex: '\\lim_{x \\to 0} \\frac{\\sin x}{x}',
    description: 'Limit as variable approaches target',
  },
  {
    name: 'Summation',
    category: 'Calculus',
    latex: '\\sum_{i=1}^{n} i^2',
    description: 'Series sum from i=1 to n',
  },
  {
    name: '2x2 Matrix',
    category: 'Linear Algebra',
    latex: '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}',
    description: '2x2 matrix with parenthesis',
  },
  {
    name: 'System of Cases',
    category: 'Logic',
    latex: 'f(x) = \\begin{cases} x^2 & x \\ge 0 \\\\ -x & x < 0 \\end{cases}',
    description: 'Piecewise function',
  },
  {
    name: 'Chemistry Reaction',
    category: 'Chemistry',
    latex: '\\ce{2H2 + O2 -> 2H2O}',
    description: 'Chemical equation with stoichiometric coefficients',
  },
  {
    name: 'Quadratic Formula',
    category: 'Algebra',
    latex: 'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}',
    description: 'Roots of quadratic equation',
  },
];

export function VisualFormulaModal({
  isOpen,
  onClose,
  onInsert,
  initialLatex = '',
}: VisualFormulaModalProps) {
  const [latexInput, setLatexInput] = useState<string>(initialLatex);
  const [isBlockMode, setIsBlockMode] = useState<boolean>(false);

  if (!isOpen) return null;

  const validation = validateLatex(latexInput, isBlockMode);
  const isValid = validation.valid && latexInput.trim().length > 0;

  const handleApplyTemplate = (templateLatex: string) => {
    setLatexInput(templateLatex);
  };

  const handleInsert = () => {
    if (!isValid) return;
    const trimmed = latexInput.trim();
    const wrapped = isBlockMode ? `$$${trimmed}$$` : `$${trimmed}$`;
    onInsert(wrapped);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="relative w-full max-w-2xl rounded-xl bg-card border border-border shadow-2xl flex flex-col max-h-[90vh] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5 bg-muted/20">
          <div className="flex items-center gap-2 text-primary font-semibold">
            <Sparkles className="h-5 w-5" />
            <h3 className="text-base text-foreground font-semibold">Visual Formula Editor</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-5 space-y-4 overflow-y-auto">
          {/* Templates Picker */}
          <div>
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider block mb-2">
              Choose Formula Template or Preset:
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
              {TEMPLATES.map((t) => (
                <button
                  key={t.name}
                  type="button"
                  onClick={() => handleApplyTemplate(t.latex)}
                  title={t.description}
                  className="flex flex-col items-start p-2 rounded-lg border border-border bg-background hover:bg-primary/10 hover:border-primary/40 transition-all text-left text-xs"
                >
                  <span className="font-medium text-foreground">{t.name}</span>
                  <span className="text-[10px] text-muted-foreground">{t.category}</span>
                </button>
              ))}
            </div>
          </div>

          {/* LaTeX Input */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="latex-editor-input" className="text-xs font-semibold text-foreground">
                LaTeX Code:
              </label>
              <div className="flex items-center gap-2 text-xs">
                <label className="flex items-center gap-1 cursor-pointer">
                  <input
                    type="radio"
                    name="displayMode"
                    checked={!isBlockMode}
                    onChange={() => setIsBlockMode(false)}
                    className="accent-primary"
                  />
                  <span>Inline ($...$)</span>
                </label>
                <label className="flex items-center gap-1 cursor-pointer">
                  <input
                    type="radio"
                    name="displayMode"
                    checked={isBlockMode}
                    onChange={() => setIsBlockMode(true)}
                    className="accent-primary"
                  />
                  <span>Block ($$...$$)</span>
                </label>
              </div>
            </div>
            <textarea
              id="latex-editor-input"
              value={latexInput}
              onChange={(e) => setLatexInput(e.target.value)}
              placeholder="e.g. \frac{-b \pm \sqrt{b^2 - 4ac}}{2a} or \ce{H2O}"
              rows={3}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>

          {/* Live Preview Box */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
              <span>Live KaTeX Preview:</span>
              {latexInput.trim() ? (
                validation.valid ? (
                  <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Valid Formula
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-destructive">
                    <AlertCircle className="h-3.5 w-3.5" /> Syntax Error
                  </span>
                )
              ) : null}
            </div>

            <div className="min-h-[70px] rounded-lg border border-border bg-muted/40 p-3 flex items-center justify-center overflow-x-auto">
              {latexInput.trim() ? (
                validation.valid ? (
                  <MathText
                    content={isBlockMode ? `$$${latexInput}$$` : `$${latexInput}$`}
                    className="text-base font-normal text-foreground"
                  />
                ) : (
                  <div className="text-xs font-mono text-destructive text-center p-1">
                    {validation.error || 'Invalid LaTeX syntax'}
                  </div>
                )
              ) : (
                <div className="text-xs text-muted-foreground italic flex items-center gap-1">
                  <HelpCircle className="h-3.5 w-3.5" /> Formula preview will appear here
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-3 bg-muted/10">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            disabled={!isValid}
            onClick={handleInsert}
            className="gap-1.5"
          >
            <Sparkles className="h-4 w-4" />
            <span>Insert Formula</span>
          </Button>
        </div>
      </div>
    </div>
  );
}
