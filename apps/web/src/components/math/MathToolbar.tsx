import { useState, type ReactNode } from 'react';
import { Button } from '@xconnect/ui';
import {
  Sigma,
  Pi,
  Divide,
  ArrowRight,
  FlaskConical,
  Sparkles,
  ChevronDown,
  Atom,
} from 'lucide-react';

export interface MathToolbarProps {
  onInsert: (snippet: string) => void;
  onOpenVisualEditor?: () => void;
  disabled?: boolean;
}

interface SymbolGroup {
  id: string;
  label: string;
  icon: ReactNode;
  symbols: { label: string; latex: string; tooltip: string }[];
}

const SYMBOL_GROUPS: SymbolGroup[] = [
  {
    id: 'fractions',
    label: 'Structure',
    icon: <Divide className="h-3.5 w-3.5" />,
    symbols: [
      { label: 'a/b', latex: '\\frac{a}{b}', tooltip: 'Fraction' },
      { label: 'x²', latex: 'x^{2}', tooltip: 'Superscript / Power' },
      { label: 'xᵢ', latex: 'x_{i}', tooltip: 'Subscript' },
      { label: '√x', latex: '\\sqrt{x}', tooltip: 'Square Root' },
      { label: 'ⁿ√x', latex: '\\sqrt[n]{x}', tooltip: 'N-th Root' },
      { label: '|x|', latex: '|x|', tooltip: 'Absolute value' },
      { label: '(x)', latex: '\\left( x \\right)', tooltip: 'Auto-sizing brackets' },
      { label: '[x]', latex: '\\left[ x \\right]', tooltip: 'Auto-sizing square brackets' },
    ],
  },
  {
    id: 'greek',
    label: 'Greek',
    icon: <Pi className="h-3.5 w-3.5" />,
    symbols: [
      { label: 'α', latex: '\\alpha', tooltip: 'alpha' },
      { label: 'β', latex: '\\beta', tooltip: 'beta' },
      { label: 'γ', latex: '\\gamma', tooltip: 'gamma' },
      { label: 'δ', latex: '\\delta', tooltip: 'delta' },
      { label: 'ε', latex: '\\epsilon', tooltip: 'epsilon' },
      { label: 'θ', latex: '\\theta', tooltip: 'theta' },
      { label: 'λ', latex: '\\lambda', tooltip: 'lambda' },
      { label: 'μ', latex: '\\mu', tooltip: 'mu' },
      { label: 'π', latex: '\\pi', tooltip: 'pi' },
      { label: 'σ', latex: '\\sigma', tooltip: 'sigma' },
      { label: 'τ', latex: '\\tau', tooltip: 'tau' },
      { label: 'φ', latex: '\\phi', tooltip: 'phi' },
      { label: 'ω', latex: '\\omega', tooltip: 'omega' },
      { label: 'Δ', latex: '\\Delta', tooltip: 'Delta' },
      { label: 'Ω', latex: '\\Omega', tooltip: 'Omega' },
      { label: 'Σ', latex: '\\Sigma', tooltip: 'Sigma' },
    ],
  },
  {
    id: 'calculus',
    label: 'Calculus',
    icon: <Sigma className="h-3.5 w-3.5" />,
    symbols: [
      { label: '∫', latex: '\\int_{a}^{b} f(x)\\,dx', tooltip: 'Definite Integral' },
      { label: '∬', latex: '\\iint_{D} f(x,y)\\,dx\\,dy', tooltip: 'Double Integral' },
      { label: '∑', latex: '\\sum_{i=1}^{n} x_i', tooltip: 'Summation' },
      { label: '∏', latex: '\\prod_{i=1}^{n} x_i', tooltip: 'Product' },
      { label: 'lim', latex: '\\lim_{x \\to 0} f(x)', tooltip: 'Limit' },
      { label: 'df/dx', latex: '\\frac{df}{dx}', tooltip: 'Derivative' },
      { label: '∂f/∂x', latex: '\\frac{\\partial f}{\\partial x}', tooltip: 'Partial Derivative' },
      { label: '∞', latex: '\\infty', tooltip: 'Infinity' },
    ],
  },
  {
    id: 'operators',
    label: 'Operators',
    icon: <Atom className="h-3.5 w-3.5" />,
    symbols: [
      { label: '±', latex: '\\pm', tooltip: 'Plus-minus' },
      { label: '×', latex: '\\times', tooltip: 'Times' },
      { label: '÷', latex: '\\div', tooltip: 'Divide' },
      { label: '·', latex: '\\cdot', tooltip: 'Dot product' },
      { label: '≠', latex: '\\neq', tooltip: 'Not equal' },
      { label: '≤', latex: '\\le', tooltip: 'Less than or equal' },
      { label: '≥', latex: '\\ge', tooltip: 'Greater than or equal' },
      { label: '≈', latex: '\\approx', tooltip: 'Approximately' },
      { label: '≡', latex: '\\equiv', tooltip: 'Equivalent' },
      { label: '∝', latex: '\\propto', tooltip: 'Proportional' },
      { label: '°', latex: '^{\\circ}', tooltip: 'Degree' },
      { label: '°C', latex: '^{\\circ}\\text{C}', tooltip: 'Degrees Celsius' },
    ],
  },
  {
    id: 'arrows_vectors',
    label: 'Arrows & Vectors',
    icon: <ArrowRight className="h-3.5 w-3.5" />,
    symbols: [
      { label: '→', latex: '\\to', tooltip: 'Right arrow' },
      { label: '←', latex: '\\gets', tooltip: 'Left arrow' },
      { label: '⇒', latex: '\\implies', tooltip: 'Implies' },
      { label: '⇔', latex: '\\iff', tooltip: 'If and only if' },
      { label: 'v⃗', latex: '\\vec{v}', tooltip: 'Vector' },
      { label: 'û', latex: '\\hat{u}', tooltip: 'Unit vector / hat' },
      { label: 'x̄', latex: '\\bar{x}', tooltip: 'Mean / bar' },
      { label: 'ẋ', latex: '\\dot{x}', tooltip: 'Time derivative dot' },
    ],
  },
  {
    id: 'chemistry',
    label: 'Chemistry',
    icon: <FlaskConical className="h-3.5 w-3.5" />,
    symbols: [
      { label: 'H₂O', latex: '\\ce{H2O}', tooltip: 'Water formula' },
      { label: 'A + B → C', latex: '\\ce{A + B -> C}', tooltip: 'Reaction arrow' },
      { label: 'A ⇌ B', latex: '\\ce{A <=> B}', tooltip: 'Equilibrium' },
      { label: 'CO₂', latex: '\\ce{CO2}', tooltip: 'Carbon dioxide' },
      { label: 'H⁺', latex: '\\ce{H+}', tooltip: 'Ion' },
      { label: 'SO₄²⁻', latex: '\\ce{SO4^2-}', tooltip: 'Sulfate ion' },
      { label: '²³⁵₉₂U', latex: '\\ce{^{235}_{92}U}', tooltip: 'Isotope' },
    ],
  },
];

export function MathToolbar({ onInsert, onOpenVisualEditor, disabled = false }: MathToolbarProps) {
  const [activeTab, setActiveTab] = useState<string>('fractions');
  const [isExpanded, setIsExpanded] = useState<boolean>(false);

  const currentGroup = SYMBOL_GROUPS.find((g) => g.id === activeTab) || SYMBOL_GROUPS[0];

  const handleInsertSymbol = (latex: string) => {
    // If not already wrapped in $...$, wrap in $...$
    const formatted = latex.startsWith('$') ? latex : `$${latex}$`;
    onInsert(formatted);
  };

  return (
    <div className="rounded-lg border border-border/80 bg-muted/30 p-2 text-sm shadow-xs transition-all">
      <div className="flex flex-wrap items-center justify-between gap-1.5 pb-1.5 border-b border-border/50">
        <div className="flex flex-wrap items-center gap-1">
          {SYMBOL_GROUPS.map((group) => (
            <button
              key={group.id}
              type="button"
              disabled={disabled}
              onClick={() => {
                setActiveTab(group.id);
                setIsExpanded(true);
              }}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium transition-colors ${
                activeTab === group.id && isExpanded
                  ? 'bg-primary text-primary-foreground shadow-xs'
                  : 'bg-background/80 hover:bg-muted text-foreground/80 hover:text-foreground border border-border/40'
              }`}
            >
              {group.icon}
              <span>{group.label}</span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          {onOpenVisualEditor && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={disabled}
              onClick={onOpenVisualEditor}
              className="h-7 px-2.5 text-xs gap-1.5 border-primary/40 text-primary hover:bg-primary/10"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Visual Editor</span>
            </Button>
          )}

          <button
            type="button"
            onClick={() => setIsExpanded(!isExpanded)}
            className="p-1 rounded hover:bg-muted text-muted-foreground transition-transform"
            title={isExpanded ? 'Collapse palette' : 'Expand palette'}
          >
            <ChevronDown className={`h-4 w-4 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
          </button>
        </div>
      </div>

      {isExpanded && (
        <div className="pt-2 flex flex-wrap gap-1.5">
          {currentGroup.symbols.map((item, idx) => (
            <button
              key={idx}
              type="button"
              disabled={disabled}
              onClick={() => handleInsertSymbol(item.latex)}
              title={`${item.tooltip} (${item.latex})`}
              className="inline-flex items-center justify-center min-w-[34px] h-7 px-2 text-xs font-mono rounded bg-card hover:bg-primary/15 hover:border-primary/50 text-foreground border border-border transition-all shadow-2xs hover:scale-105 active:scale-95"
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
