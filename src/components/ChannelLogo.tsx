import { useState } from 'react';
import { Tv } from 'lucide-react';

interface ChannelLogoProps {
  name: string;
  src?: string;
  size?: 'sm' | 'md' | 'lg';
}

const ACCENT_PALETTES = [
  'bg-emerald-950/90 text-emerald-300 border-emerald-800/70',
  'bg-sky-950/90 text-sky-300 border-sky-800/70',
  'bg-amber-950/90 text-amber-300 border-amber-800/70',
  'bg-teal-950/90 text-teal-300 border-teal-800/70',
  'bg-indigo-950/90 text-indigo-300 border-indigo-800/70',
  'bg-slate-800 text-slate-200 border-slate-700',
];

function getInitials(name: string): string {
  const words = name
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return 'TV';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

function getPalette(name: string): string {
  let sum = 0;
  for (let i = 0; i < name.length; i += 1) {
    sum += name.charCodeAt(i);
  }
  return ACCENT_PALETTES[sum % ACCENT_PALETTES.length];
}

export function ChannelLogo({ name, src, size = 'sm' }: ChannelLogoProps) {
  const [imgError, setImgError] = useState(false);

  const dims =
    size === 'lg'
      ? 'w-12 h-12 rounded-xl text-sm'
      : size === 'md'
        ? 'w-10 h-10 rounded-lg text-xs'
        : 'w-9 h-9 rounded-lg text-[11px]';

  if (src && !imgError) {
    return (
      <div className={`${dims} shrink-0 overflow-hidden bg-slate-900 border border-slate-700/80 flex items-center justify-center`}>
        <img
          src={src}
          alt={name}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setImgError(true)}
          className="w-full h-full object-contain p-0.5"
        />
      </div>
    );
  }

  const initials = getInitials(name);
  const palette = getPalette(name);

  return (
    <div
      className={`${dims} shrink-0 border flex items-center justify-center font-bold tracking-tight ${palette}`}
      aria-hidden="true"
    >
      {initials || <Tv className="w-4 h-4" />}
    </div>
  );
}
