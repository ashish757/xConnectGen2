import React from 'react';
import katex from 'katex';
import 'katex/dist/contrib/mhchem.mjs';

export interface LatexValidationResult {
  valid: boolean;
  error?: string;
}

export function validateLatex(latex: string, displayMode = false): LatexValidationResult {
  if (!latex.trim()) {
    return { valid: true };
  }
  try {
    katex.renderToString(latex, {
      displayMode,
      throwOnError: true,
      trust: false,
      maxSize: 50,
      maxExpand: 100,
    });
    return { valid: true };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return { valid: false, error: message };
  }
}

export interface LatexFormulaError {
  formula: string;
  isBlock: boolean;
  error: string;
}

export function findLatexErrors(text: string): LatexFormulaError[] {
  if (!text) return [];
  const errors: LatexFormulaError[] = [];

  // 1. Find block formulas $$...$$
  const blockRegex = /\$\$([\s\S]*?)\$\$/g;
  let match: RegExpExecArray | null;
  const blockRanges: [number, number][] = [];

  while ((match = blockRegex.exec(text)) !== null) {
    blockRanges.push([match.index, match.index + match[0].length]);
    const formula = match[1].trim();
    const res = validateLatex(formula, true);
    if (!res.valid) {
      errors.push({ formula, isBlock: true, error: res.error || 'Invalid formula' });
    }
  }

  // 2. Find inline formulas $...$ not inside block ranges and not escaped
  const inlineRegex = /(?<!\\)\$([^\$\n]+?)(?<!\\)\$/g;
  while ((match = inlineRegex.exec(text)) !== null) {
    const start = match.index;
    const end = start + match[0].length;
    // Check if within any block range
    const inBlock = blockRanges.some(([bStart, bEnd]) => start >= bStart && end <= bEnd);
    if (!inBlock) {
      const formula = match[1].trim();
      const res = validateLatex(formula, false);
      if (!res.valid) {
        errors.push({ formula, isBlock: false, error: res.error || 'Invalid formula' });
      }
    }
  }

  return errors;
}

export interface MathTextProps {
  content?: string | null;
  className?: string;
}

function formatSafeMarkdown(text: string): React.ReactNode[] {
  // Convert basic markdown: `code`, **bold**, *italic*, \n into React elements
  const lines = text.split('\n');
  return lines.flatMap((line, lineIdx) => {
    // Process formatting tokens
    const tokens: React.ReactNode[] = [];
    const regex = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g;
    let lastIndex = 0;
    let match: RegExpExecArray | null;

    while ((match = regex.exec(line)) !== null) {
      if (match.index > lastIndex) {
        tokens.push(line.substring(lastIndex, match.index));
      }
      const token = match[0];
      if (token.startsWith('`') && token.endsWith('`')) {
        tokens.push(
          <code
            key={`code-${lineIdx}-${match.index}`}
            className="px-1 py-0.5 rounded bg-muted font-mono text-xs"
          >
            {token.slice(1, -1)}
          </code>,
        );
      } else if (token.startsWith('**') && token.endsWith('**')) {
        tokens.push(
          <strong key={`b-${lineIdx}-${match.index}`} className="font-semibold">
            {token.slice(2, -2)}
          </strong>,
        );
      } else if (token.startsWith('*') && token.endsWith('*')) {
        tokens.push(
          <em key={`i-${lineIdx}-${match.index}`} className="italic">
            {token.slice(1, -1)}
          </em>,
        );
      }
      lastIndex = match.index + token.length;
    }

    if (lastIndex < line.length) {
      tokens.push(line.substring(lastIndex));
    }

    if (lineIdx < lines.length - 1) {
      return [...tokens, <br key={`br-${lineIdx}`} />];
    }
    return tokens;
  });
}

export function MathText({ content, className = '' }: MathTextProps) {
  if (!content) {
    return null;
  }

  // Parse text into tokens: block math, inline math, and plain text
  const elements: React.ReactNode[] = [];
  let keyCounter = 0;

  // Split by block math $$...$$
  const blockParts = content.split(/(\$\$[\s\S]*?\$\$)/g);

  for (const blockPart of blockParts) {
    if (blockPart.startsWith('$$') && blockPart.endsWith('$$') && blockPart.length >= 4) {
      const formula = blockPart.slice(2, -2).trim();
      try {
        const html = katex.renderToString(formula, {
          displayMode: true,
          throwOnError: true,
          trust: false,
          maxSize: 50,
          maxExpand: 100,
          output: 'htmlAndMathml',
        });
        elements.push(
          <div
            key={`block-${keyCounter++}`}
            className="overflow-x-auto max-w-full my-2 py-1 text-center"
            dangerouslySetInnerHTML={{ __html: html }}
          />,
        );
      } catch (err: unknown) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        elements.push(
          <div
            key={`err-block-${keyCounter++}`}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 my-1 rounded bg-destructive/10 text-destructive text-xs font-mono border border-destructive/20 max-w-full overflow-x-auto"
            title={errorMsg}
          >
            <span>[Formula Error:</span>
            <code>$${formula}$$</code>
            <span>]</span>
          </div>,
        );
      }
    } else {
      // Split by inline math $(?<!\\)...$
      const inlineParts = blockPart.split(/((?<!\\)\$[^\$\n]+?(?<!\\)\$)/g);
      for (const inlinePart of inlineParts) {
        if (
          inlinePart.startsWith('$') &&
          inlinePart.endsWith('$') &&
          inlinePart.length >= 2 &&
          !inlinePart.startsWith('$$')
        ) {
          const formula = inlinePart.slice(1, -1).trim();
          try {
            const html = katex.renderToString(formula, {
              displayMode: false,
              throwOnError: true,
              trust: false,
              maxSize: 50,
              maxExpand: 100,
              output: 'htmlAndMathml',
            });
            elements.push(
              <span
                key={`inline-${keyCounter++}`}
                className="inline-block max-w-full overflow-x-auto align-middle mx-0.5"
                dangerouslySetInnerHTML={{ __html: html }}
              />,
            );
          } catch (err: unknown) {
            const errorMsg = err instanceof Error ? err.message : String(err);
            elements.push(
              <span
                key={`err-inline-${keyCounter++}`}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-destructive/10 text-destructive text-xs font-mono border border-destructive/20 align-middle mx-0.5"
                title={errorMsg}
              >
                <span>[Formula error:</span>
                <code>${formula}$</code>
                <span>]</span>
              </span>,
            );
          }
        } else if (inlinePart) {
          // Replace escaped dollars `\$` with `$`
          const unescaped = inlinePart.replace(/\\\$/g, '$');
          elements.push(
            <React.Fragment key={`text-${keyCounter++}`}>
              {formatSafeMarkdown(unescaped)}
            </React.Fragment>,
          );
        }
      }
    }
  }

  return (
    <div className={`break-words leading-relaxed ${className}`}>
      {elements}
    </div>
  );
}
