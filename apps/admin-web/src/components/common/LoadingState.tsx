import React from 'react';
import { Loader2 } from 'lucide-react';

interface LoadingStateProps {
  message?: string;
  fullScreen?: boolean;
}

export const LoadingState: React.FC<LoadingStateProps> = ({
  message = 'Loading...',
  fullScreen = true,
}) => {
  const content = (
    <div className="flex flex-col items-center justify-center gap-3 p-6">
      <div className="relative flex items-center justify-center">
        <div className="w-10 h-10 rounded-full border-2 border-indigo-500/20 animate-ping absolute" />
        <Loader2 className="w-8 h-8 animate-spin text-indigo-500" />
      </div>
      <p className="text-xs font-medium text-slate-400 tracking-wide">{message}</p>
    </div>
  );

  if (fullScreen) {
    return (
      <div className="min-h-screen w-full bg-slate-950 flex items-center justify-center">
        {content}
      </div>
    );
  }

  return content;
};
