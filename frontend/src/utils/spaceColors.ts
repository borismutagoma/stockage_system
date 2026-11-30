import type { SpaceColor } from '../types';

export const SPACE_COLORS: { id: SpaceColor; label: string; dot: string }[] = [
  { id: 'indigo', label: 'Indigo', dot: 'bg-indigo-500' },
  { id: 'emerald', label: 'Emerald', dot: 'bg-emerald-500' },
  { id: 'amber', label: 'Amber', dot: 'bg-amber-500' },
  { id: 'rose', label: 'Rose', dot: 'bg-rose-500' },
  { id: 'sky', label: 'Sky', dot: 'bg-sky-500' },
  { id: 'violet', label: 'Violet', dot: 'bg-violet-500' },
];

export function getSpaceDotClass(color: string | undefined): string {
  const match = SPACE_COLORS.find((c) => c.id === color);
  return match ? match.dot : 'bg-indigo-500';
}
