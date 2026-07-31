import type { GameColor } from '../services/protocol/events';

export const COLOR_PRESENTATION: Record<GameColor, { label: string; preview: string }> = {
  red: { label: 'Vermelho', preview: '#EF4444' },
  orange: { label: 'Laranja', preview: '#F97316' },
  yellow: { label: 'Amarelo', preview: '#EAB308' },
  green: { label: 'Verde', preview: '#22C55E' },
  blue: { label: 'Azul', preview: '#3B82F6' },
  purple: { label: 'Roxo', preview: '#A855F7' },
  pink: { label: 'Rosa', preview: '#EC4899' },
  brown: { label: 'Marrom', preview: '#9A5B31' },
  black: { label: 'Preto', preview: '#1F2937' },
  white: { label: 'Branco', preview: '#E2E8F0' },
  gray: { label: 'Cinza', preview: '#6B7280' },
};

export function colorLabel(color: GameColor): string {
  return COLOR_PRESENTATION[color].label;
}

export function colorToneLabel(color: GameColor, index: number): string {
  return `${colorLabel(color)} — tom ${index + 1}`;
}
