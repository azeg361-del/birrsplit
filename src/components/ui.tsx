import type { ReactNode } from 'react';
import { formatETB } from '../lib/money.ts';

const AVATAR_TONES = 6;

export function Avatar({ name, id, size = 'md' }: { name: string; id: string; size?: 'sm' | 'md' | 'lg' }) {
  let hash = 0;
  for (const ch of id) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');
  return (
    <span className={`avatar avatar-${size} tone-${hash % AVATAR_TONES}`} aria-hidden="true">
      {initials || '?'}
    </span>
  );
}

export function Money({ cents, signed = false, className = '' }: { cents: number; signed?: boolean; className?: string }) {
  const tone = !signed || cents === 0 ? '' : cents > 0 ? 'pos' : 'neg';
  const text = signed && cents > 0 ? `+${formatETB(cents)}` : formatETB(cents);
  return <span className={`money ${tone} ${className}`}>{text}</span>;
}

export function Loading({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="loading" role="status">
      <span className="spinner" aria-hidden="true" />
      {label}
    </div>
  );
}

export function ErrorNote({ children }: { children: ReactNode }) {
  return (
    <p className="error-note" role="alert">
      {children}
    </p>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <p className="empty-title">{title}</p>
      {children}
    </div>
  );
}
