import * as React from 'react';
import {
  Keyboard,
  Image as ImageIcon,
  CheckCircle2,
  Trash2,
  Loader2,
  Sparkles,
  Eye,
  EyeOff,
  AlertCircle,
  X,
} from 'lucide-react';
import { MathText, findLatexErrors } from '@xconnect/ui';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Alert, AlertDescription } from '../ui/alert';
import { useUploadQuizImageMutation } from '../../api/apiSlice';

export interface UnifiedOptionItem {
  id?: string;
  text: string;
  imageUrl?: string | null;
  isCorrect: boolean;
}

export interface UnifiedQuestionData {
  text: string;
  imageUrl?: string | null;
  options: UnifiedOptionItem[];
}

export interface UnifiedQuestionEditorProps {
  value: UnifiedQuestionData;
  onChange: (data: UnifiedQuestionData) => void;
  onSave?: () => void;
  onCancel?: () => void;
  isSaving?: boolean;
  saveLabel?: string;
  cancelLabel?: string;
  extraHeader?: React.ReactNode;
  extraFooter?: React.ReactNode;
  autoFocus?: boolean;
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D'];

interface SymbolCategory {
  name: string;
  symbols: Array<{ label: string; snippet: string; tooltip: string }>;
}

const SYMBOL_CATEGORIES: SymbolCategory[] = [
  {
    name: 'Basic / Algebra',
    symbols: [
      { label: 'a/b', snippet: '$\\frac{a}{b}$', tooltip: 'Fraction' },
      { label: 'x²', snippet: '$x^{2}$', tooltip: 'Superscript / Power' },
      { label: 'xᵢ', snippet: '$x_{i}$', tooltip: 'Subscript' },
      { label: '√x', snippet: '$\\sqrt{x}$', tooltip: 'Square Root' },
      { label: 'ⁿ√x', snippet: '$\\sqrt[n]{x}$', tooltip: 'N-th Root' },
      { label: '±', snippet: '$\\pm$', tooltip: 'Plus-minus' },
      { label: '×', snippet: '$\\times$', tooltip: 'Multiplication' },
      { label: '÷', snippet: '$\\div$', tooltip: 'Division' },
      { label: '|x|', snippet: '$|x|$', tooltip: 'Absolute Value' },
      { label: '∞', snippet: '$\\infty$', tooltip: 'Infinity' },
    ],
  },
  {
    name: 'Greek Letters',
    symbols: [
      { label: 'α', snippet: '$\\alpha$', tooltip: 'alpha' },
      { label: 'β', snippet: '$\\beta$', tooltip: 'beta' },
      { label: 'γ', snippet: '$\\gamma$', tooltip: 'gamma' },
      { label: 'δ', snippet: '$\\delta$', tooltip: 'delta' },
      { label: 'θ', snippet: '$\\theta$', tooltip: 'theta' },
      { label: 'λ', snippet: '$\\lambda$', tooltip: 'lambda' },
      { label: 'μ', snippet: '$\\mu$', tooltip: 'mu' },
      { label: 'π', snippet: '$\\pi$', tooltip: 'pi' },
      { label: 'σ', snippet: '$\\sigma$', tooltip: 'sigma' },
      { label: 'ω', snippet: '$\\omega$', tooltip: 'omega' },
      { label: 'Δ', snippet: '$\\Delta$', tooltip: 'Delta' },
      { label: 'Ω', snippet: '$\\Omega$', tooltip: 'Omega' },
      { label: 'Σ', snippet: '$\\Sigma$', tooltip: 'Sigma' },
    ],
  },
  {
    name: 'Calculus',
    symbols: [
      { label: '∫', snippet: '$\\int_{a}^{b} f(x)\\,dx$', tooltip: 'Definite Integral' },
      { label: '∬', snippet: '$\\iint_{D} f(x,y)\\,dA$', tooltip: 'Double Integral' },
      { label: '∑', snippet: '$\\sum_{i=1}^{n} x_i$', tooltip: 'Summation' },
      { label: '∏', snippet: '$\\prod_{i=1}^{n} x_i$', tooltip: 'Product' },
      { label: 'lim', snippet: '$\\lim_{x \\to 0} f(x)$', tooltip: 'Limit' },
      { label: 'df/dx', snippet: '$\\frac{df}{dx}$', tooltip: 'Derivative' },
      { label: '∂f/∂x', snippet: '$\\frac{\\partial f}{\\partial x}$', tooltip: 'Partial Derivative' },
    ],
  },
  {
    name: 'Relations & Sets',
    symbols: [
      { label: '≠', snippet: '$\\neq$', tooltip: 'Not equal' },
      { label: '≤', snippet: '$\\le$', tooltip: 'Less than or equal' },
      { label: '≥', snippet: '$\\ge$', tooltip: 'Greater than or equal' },
      { label: '≈', snippet: '$\\approx$', tooltip: 'Approximately' },
      { label: '∈', snippet: '$\\in$', tooltip: 'Element of' },
      { label: '∉', snippet: '$\\notin$', tooltip: 'Not element of' },
      { label: '⊂', snippet: '$\\subset$', tooltip: 'Subset' },
      { label: '∪', snippet: '$\\cup$', tooltip: 'Union' },
      { label: '∩', snippet: '$\\cap$', tooltip: 'Intersection' },
      { label: '→', snippet: '$\\to$', tooltip: 'Right Arrow' },
      { label: '⇒', snippet: '$\\implies$', tooltip: 'Implies' },
      { label: '⇔', snippet: '$\\iff$', tooltip: 'If and only if' },
      { label: '°', snippet: '$^{\\circ}$', tooltip: 'Degree' },
    ],
  },
  {
    name: 'Chemistry',
    symbols: [
      { label: 'H₂O', snippet: '$\\ce{H2O}$', tooltip: 'Water formula' },
      { label: 'CO₂', snippet: '$\\ce{CO2}$', tooltip: 'Carbon dioxide' },
      { label: 'H⁺', snippet: '$\\ce{H+}$', tooltip: 'Hydrogen ion' },
      { label: 'SO₄²⁻', snippet: '$\\ce{SO4^2-}$', tooltip: 'Sulfate ion' },
      { label: '→', snippet: '$\\ce{->}$', tooltip: 'Reaction arrow' },
      { label: '⇌', snippet: '$\\ce{<=>}$', tooltip: 'Equilibrium arrow' },
    ],
  },
];

export function UnifiedQuestionEditor({
  value,
  onChange,
  onSave,
  onCancel,
  isSaving = false,
  saveLabel = 'Save Question',
  cancelLabel = 'Cancel',
  extraHeader,
  extraFooter,
  autoFocus = true,
}: UnifiedQuestionEditorProps) {
  const [activeKeyboardTarget, setActiveKeyboardTarget] = React.useState<
    'question' | number | null
  >(null);
  const [activeTab, setActiveTab] = React.useState<string>(SYMBOL_CATEGORIES[0].name);
  const [showLivePreview, setShowLivePreview] = React.useState<boolean>(true);
  const [isUploadingImage, setIsUploadingImage] = React.useState<boolean>(false);
  const [uploadError, setUploadError] = React.useState<string | null>(null);

  const [uploadImage] = useUploadQuizImageMutation();

  const questionInputRef = React.useRef<HTMLTextAreaElement>(null);
  const optionRefs = React.useRef<Array<HTMLInputElement | null>>([]);
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const [pendingUploadTarget, setPendingUploadTarget] = React.useState<
    'question' | number | null
  >(null);

  React.useEffect(() => {
    if (autoFocus && questionInputRef.current) {
      questionInputRef.current.focus();
    }
  }, [autoFocus]);

  // Insert symbol snippet into active target field
  const handleInsertSymbol = (snippet: string) => {
    if (activeKeyboardTarget === 'question') {
      const textarea = questionInputRef.current;
      if (textarea) {
        const start = textarea.selectionStart || 0;
        const end = textarea.selectionEnd || 0;
        const prev = value.text || '';
        const next = prev.substring(0, start) + snippet + prev.substring(end);
        onChange({ ...value, text: next });
        setTimeout(() => {
          textarea.focus();
          textarea.setSelectionRange(start + snippet.length, start + snippet.length);
        }, 0);
      } else {
        onChange({ ...value, text: (value.text ? `${value.text} ` : '') + snippet });
      }
    } else if (typeof activeKeyboardTarget === 'number') {
      const idx = activeKeyboardTarget;
      const input = optionRefs.current[idx];
      const opt = value.options[idx] || { text: '', isCorrect: false };
      if (input) {
        const start = input.selectionStart || 0;
        const end = input.selectionEnd || 0;
        const prev = opt.text || '';
        const next = prev.substring(0, start) + snippet + prev.substring(end);
        const nextOptions = [...value.options];
        nextOptions[idx] = { ...opt, text: next };
        onChange({ ...value, options: nextOptions });
        setTimeout(() => {
          input.focus();
          input.setSelectionRange(start + snippet.length, start + snippet.length);
        }, 0);
      } else {
        const nextOptions = [...value.options];
        nextOptions[idx] = { ...opt, text: (opt.text ? `${opt.text} ` : '') + snippet };
        onChange({ ...value, options: nextOptions });
      }
    }
  };

  // Image Upload Trigger
  const triggerImageUpload = (target: 'question' | number) => {
    setPendingUploadTarget(target);
    setUploadError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  };

  // Handle Image File Selected
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || pendingUploadTarget === null) return;

    if (!file.type.startsWith('image/')) {
      setUploadError('Please select a valid image file (PNG, JPG, WebP, GIF, SVG).');
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setUploadError('Image size exceeds 10MB limit.');
      return;
    }

    setIsUploadingImage(true);
    setUploadError(null);

    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await uploadImage(formData).unwrap();

      if (pendingUploadTarget === 'question') {
        onChange({ ...value, imageUrl: res.url });
      } else if (typeof pendingUploadTarget === 'number') {
        const nextOptions = [...value.options];
        nextOptions[pendingUploadTarget] = {
          ...nextOptions[pendingUploadTarget],
          imageUrl: res.url,
        };
        onChange({ ...value, options: nextOptions });
      }
    } catch (err: any) {
      setUploadError(err?.data?.message || err?.message || 'Failed to upload image.');
    } finally {
      setIsUploadingImage(false);
      setPendingUploadTarget(null);
    }
  };

  // Remove Image
  const handleRemoveImage = (target: 'question' | number) => {
    if (target === 'question') {
      onChange({ ...value, imageUrl: null });
    } else {
      const nextOptions = [...value.options];
      nextOptions[target] = { ...nextOptions[target], imageUrl: null };
      onChange({ ...value, options: nextOptions });
    }
  };

  // Option text change
  const handleOptionTextChange = (idx: number, newText: string) => {
    const nextOptions = [...value.options];
    nextOptions[idx] = { ...nextOptions[idx], text: newText };
    onChange({ ...value, options: nextOptions });
  };

  // Select correct option
  const handleSelectCorrectOption = (idx: number) => {
    const nextOptions = value.options.map((opt, i) => ({
      ...opt,
      isCorrect: i === idx,
    }));
    onChange({ ...value, options: nextOptions });
  };

  // Paste handler to detect and format LaTeX notation if unescaped
  const handlePasteQuestion = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const pasted = e.clipboardData.getData('text');
    // If pasted content has unescaped TeX commands like \frac, \sqrt, \alpha without $, offer seamless handling
    if (
      pasted.includes('\\') &&
      !pasted.includes('$') &&
      /\\(frac|sqrt|alpha|beta|gamma|theta|int|sum|pm|times|div|le|ge|neq|ce)/.test(pasted)
    ) {
      // Auto-wrap unescaped LaTeX math in $...$
      e.preventDefault();
      const wrapped = `$${pasted.trim()}$`;
      const textarea = questionInputRef.current;
      if (textarea) {
        const start = textarea.selectionStart || 0;
        const end = textarea.selectionEnd || 0;
        const prev = value.text || '';
        const next = prev.substring(0, start) + wrapped + prev.substring(end);
        onChange({ ...value, text: next });
      }
    }
  };

  const questionLatexErrors = findLatexErrors(value.text || '');

  return (
    <div className="flex flex-col gap-5 w-full bg-card rounded-xl border border-border p-4 sm:p-6 shadow-sm">
      {/* Hidden file input for uploads */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleFileChange}
      />

      {extraHeader}

      {uploadError && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>{uploadError}</AlertDescription>
        </Alert>
      )}

      {/* QUESTION STATEMENT SECTION */}
      <div className="flex flex-col gap-2 rounded-xl border border-border/80 bg-background/60 p-4 shadow-xs transition-all">
        <div className="flex items-center justify-between gap-2 pb-1">
          <div className="flex items-center gap-2">
            <span className="flex items-center justify-center h-6 w-6 rounded-md bg-primary/10 text-primary text-xs font-bold">
              Q
            </span>
            <Label className="text-sm font-semibold text-foreground">
              Question Statement
            </Label>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowLivePreview(!showLivePreview)}
              className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/80 transition-colors"
              title={showLivePreview ? 'Hide Live Preview' : 'Show Live Preview'}
            >
              {showLivePreview ? (
                <>
                  <EyeOff className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Hide Preview</span>
                </>
              ) : (
                <>
                  <Eye className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Live Preview</span>
                </>
              )}
            </button>

            {/* Keyboard Symbol Palette Button */}
            <button
              type="button"
              onClick={() =>
                setActiveKeyboardTarget(
                  activeKeyboardTarget === 'question' ? null : 'question',
                )
              }
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border transition-all ${
                activeKeyboardTarget === 'question'
                  ? 'bg-primary text-primary-foreground border-primary shadow-xs'
                  : 'bg-background hover:bg-muted text-foreground/80 hover:text-foreground border-border'
              }`}
              title="Toggle math & scientific symbols keyboard"
            >
              <Keyboard className="h-3.5 w-3.5" />
              <span>Symbols</span>
            </button>

            {/* Attach Image Button */}
            <button
              type="button"
              disabled={isUploadingImage}
              onClick={() => triggerImageUpload('question')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border transition-all ${
                value.imageUrl
                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                  : 'bg-background hover:bg-muted text-foreground/80 hover:text-foreground border-border'
              }`}
              title="Attach an image to this question"
            >
              {isUploadingImage && pendingUploadTarget === 'question' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ImageIcon className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline">
                {value.imageUrl ? 'Change Image' : 'Image'}
              </span>
            </button>
          </div>
        </div>

        {/* Textarea */}
        <textarea
          ref={questionInputRef}
          value={value.text}
          onChange={(e) => onChange({ ...value, text: e.target.value })}
          onPaste={handlePasteQuestion}
          rows={3}
          placeholder="Type or paste the question statement here. Math notation like $x^2 + y^2 = r^2$ or chemistry $\ce{H2O}$ is supported automatically..."
          className="w-full resize-y rounded-lg border border-input bg-card px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary shadow-2xs font-sans leading-relaxed"
        />

        {/* Question Image Preview if attached */}
        {value.imageUrl && (
          <div className="relative inline-flex items-center gap-3 p-2 rounded-lg border border-border bg-card/80 max-w-md">
            <img
              src={value.imageUrl}
              alt="Question attachment"
              className="h-16 w-16 object-cover rounded-md border border-border"
            />
            <div className="flex flex-col flex-1 min-w-0">
              <span className="text-xs font-medium text-foreground truncate">
                Attached Image
              </span>
              <a
                href={value.imageUrl}
                target="_blank"
                rel="noreferrer"
                className="text-xs text-primary hover:underline truncate"
              >
                View full size
              </a>
            </div>
            <button
              type="button"
              onClick={() => handleRemoveImage('question')}
              className="p-1.5 rounded-md hover:bg-destructive/10 text-destructive transition-colors"
              title="Remove image"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Live LaTeX preview */}
        {showLivePreview && value.text?.trim() && (
          <div className="mt-1 rounded-lg border border-primary/20 bg-primary/5 p-3 text-sm">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-primary/80 mb-1 flex items-center gap-1">
              <Sparkles className="h-3 w-3" /> Live Render Preview
            </div>
            <div className="text-foreground leading-relaxed">
              <MathText content={value.text} />
            </div>
            {questionLatexErrors.length > 0 && (
              <div className="mt-1.5 text-xs text-amber-600 dark:text-amber-400 flex items-center gap-1">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                <span>LaTeX note: {questionLatexErrors[0].error}</span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* POP-OUT / INLINE SYMBOL KEYBOARD PALETTE */}
      {activeKeyboardTarget !== null && (
        <div className="rounded-xl border border-primary/40 bg-card p-3 shadow-md animate-in fade-in-50 duration-150">
          <div className="flex items-center justify-between pb-2 border-b border-border/60">
            <div className="flex items-center gap-1.5">
              <Keyboard className="h-4 w-4 text-primary" />
              <span className="text-xs font-semibold text-foreground">
                In-built Symbol Keyboard — Inserting into{' '}
                <span className="text-primary font-bold">
                  {activeKeyboardTarget === 'question'
                    ? 'Question Statement'
                    : `Option ${OPTION_LETTERS[activeKeyboardTarget] || ''}`}
                </span>
              </span>
            </div>
            <button
              type="button"
              onClick={() => setActiveKeyboardTarget(null)}
              className="p-1 rounded-md hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Categories */}
          <div className="flex flex-wrap gap-1 pt-2 pb-2">
            {SYMBOL_CATEGORIES.map((cat) => (
              <button
                key={cat.name}
                type="button"
                onClick={() => setActiveTab(cat.name)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                  activeTab === cat.name
                    ? 'bg-primary text-primary-foreground shadow-2xs'
                    : 'bg-muted/60 hover:bg-muted text-foreground/80'
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>

          {/* Symbol Keys Grid */}
          <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto p-1 bg-background/60 rounded-lg border border-border/40">
            {(
              SYMBOL_CATEGORIES.find((c) => c.name === activeTab)?.symbols || []
            ).map((item, sIdx) => (
              <button
                key={sIdx}
                type="button"
                onClick={() => handleInsertSymbol(item.snippet)}
                title={`${item.tooltip} (${item.snippet})`}
                className="inline-flex items-center justify-center min-w-[38px] h-8 px-2.5 text-xs font-mono font-medium rounded-md bg-card hover:bg-primary/15 hover:border-primary/50 text-foreground border border-border transition-all shadow-2xs hover:scale-105 active:scale-95"
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* OPTIONS LIST (A, B, C, D) */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <Label className="text-sm font-semibold text-foreground flex items-center gap-2">
            <span>Answer Options</span>
            <span className="text-xs font-normal text-muted-foreground">
              (Select the radio button next to the correct answer)
            </span>
          </Label>
        </div>

        <div className="grid grid-cols-1 gap-3">
          {OPTION_LETTERS.map((letter, idx) => {
            const opt = value.options[idx] || { text: '', isCorrect: idx === 0 };
            const isCorrect = Boolean(opt.isCorrect);

            return (
              <div
                key={letter}
                className={`flex flex-col gap-2 rounded-xl border p-3 transition-all ${
                  isCorrect
                    ? 'border-emerald-500/60 bg-emerald-500/5 shadow-xs'
                    : 'border-border/80 bg-background/50 hover:border-border'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  {/* Correct Option Selector Badge */}
                  <button
                    type="button"
                    onClick={() => handleSelectCorrectOption(idx)}
                    className={`flex items-center justify-center h-8 w-8 rounded-lg font-bold text-xs shrink-0 transition-all cursor-pointer ${
                      isCorrect
                        ? 'bg-emerald-600 text-white shadow-sm ring-2 ring-emerald-500/30'
                        : 'bg-muted hover:bg-primary/10 text-muted-foreground hover:text-foreground border border-border'
                    }`}
                    title={
                      isCorrect
                        ? 'Correct option selected'
                        : `Click to set Option ${letter} as the correct answer`
                    }
                  >
                    {isCorrect ? (
                      <CheckCircle2 className="h-4 w-4" />
                    ) : (
                      <span>{letter}</span>
                    )}
                  </button>

                  {/* Option Text Input */}
                  <div className="flex-1 relative">
                    <Input
                      ref={(el) => {
                        optionRefs.current[idx] = el;
                      }}
                      type="text"
                      value={opt.text}
                      onChange={(e) => handleOptionTextChange(idx, e.target.value)}
                      placeholder={`Enter text for Option ${letter}...`}
                      className={`h-9.5 text-sm ${
                        isCorrect
                          ? 'border-emerald-500/40 focus-visible:ring-emerald-500'
                          : ''
                      }`}
                    />
                  </div>

                  {/* Right-side Icon 1: Symbol Keyboard */}
                  <button
                    type="button"
                    onClick={() =>
                      setActiveKeyboardTarget(
                        activeKeyboardTarget === idx ? null : idx,
                      )
                    }
                    className={`h-9 w-9 flex items-center justify-center rounded-lg border transition-all ${
                      activeKeyboardTarget === idx
                        ? 'bg-primary text-primary-foreground border-primary shadow-xs'
                        : 'bg-card hover:bg-muted text-foreground/80 hover:text-foreground border-border'
                    }`}
                    title={`Insert math or scientific symbols into Option ${letter}`}
                  >
                    <Keyboard className="h-4 w-4" />
                  </button>

                  {/* Right-side Icon 2: Attach Image */}
                  <button
                    type="button"
                    disabled={isUploadingImage}
                    onClick={() => triggerImageUpload(idx)}
                    className={`h-9 w-9 flex items-center justify-center rounded-lg border transition-all ${
                      opt.imageUrl
                        ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/40 shadow-xs'
                        : 'bg-card hover:bg-muted text-foreground/80 hover:text-foreground border-border'
                    }`}
                    title={
                      opt.imageUrl
                        ? `Option ${letter} has an attached image (click to replace)`
                        : `Attach an image to Option ${letter}`
                    }
                  >
                    {isUploadingImage && pendingUploadTarget === idx ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <ImageIcon className="h-4 w-4" />
                    )}
                  </button>
                </div>

                {/* Option Image Preview if attached */}
                {opt.imageUrl && (
                  <div className="ml-10 flex items-center gap-2 p-1.5 rounded-lg border border-border bg-card/70 max-w-xs">
                    <img
                      src={opt.imageUrl}
                      alt={`Option ${letter} attachment`}
                      className="h-10 w-10 object-cover rounded border border-border"
                    />
                    <div className="flex flex-col flex-1 min-w-0">
                      <span className="text-[11px] font-medium text-foreground truncate">
                        Option {letter} Image
                      </span>
                      <a
                        href={opt.imageUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[11px] text-primary hover:underline"
                      >
                        Preview
                      </a>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveImage(idx)}
                      className="p-1 rounded hover:bg-destructive/10 text-destructive transition-colors"
                      title="Remove image"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                {/* Option Math Preview if text contains notation */}
                {opt.text?.includes('$') && (
                  <div className="ml-10 text-xs text-foreground/90 bg-muted/30 px-2.5 py-1 rounded border border-border/40">
                    <MathText content={opt.text} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {extraFooter}

      {/* ACTION FOOTER */}
      {(onSave || onCancel) && (
        <div className="flex items-center justify-end gap-3 pt-3 border-t border-border">
          {onCancel && (
            <Button
              type="button"
              variant="outline"
              disabled={isSaving}
              onClick={onCancel}
            >
              {cancelLabel}
            </Button>
          )}
          {onSave && (
            <Button
              type="button"
              disabled={isSaving || !value.text.trim()}
              onClick={onSave}
              className="gap-2"
            >
              {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{saveLabel}</span>
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
