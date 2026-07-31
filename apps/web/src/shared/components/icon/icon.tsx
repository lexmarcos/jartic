import './icon.css';

import {
  FaCircleExclamation,
  FaCircleInfo,
  FaCrown,
  FaEraser,
  FaPencil,
  FaThumbsUp,
  FaTrophy,
  FaVolumeHigh,
  FaVolumeXmark,
  FaXmark,
} from 'react-icons/fa6';

/** Nome estável no app -> ícone do Font Awesome 6. */
const ICONS = {
  pencil: FaPencil,
  eraser: FaEraser,
  trophy: FaTrophy,
  'hand-ok': FaThumbsUp,
  crown: FaCrown,
  close: FaXmark,
  info: FaCircleInfo,
  alert: FaCircleExclamation,
  'volume-high': FaVolumeHigh,
  'volume-muted': FaVolumeXmark,
} as const;

export type IconName = keyof typeof ICONS;

/**
 * Ícones do Font Awesome 6. O `react-icons` gera o SVG inline, então a arte
 * herda `currentColor` e acompanha o texto ao redor.
 */
export function Icon(props: { name: IconName; className?: string }) {
  const Glyph = ICONS[props.name];

  return (
    <span className={`icon${props.className ? ` ${props.className}` : ''}`} aria-hidden="true">
      <Glyph />
    </span>
  );
}
