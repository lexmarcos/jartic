import './icon.css';

/* O pack de ícones pixelados mora na raiz do monorepo (6 níveis acima). */
import pencilRaw from '../../../../../../assets/icons/design/design-pencil.svg?raw';
import eraserRaw from '../../../../../../assets/icons/interface-essential/interface-essential-eraser.svg?raw';
import trophyRaw from '../../../../../../assets/icons/interface-essential/interface-essential-trophy.svg?raw';
import handOkRaw from '../../../../../../assets/icons/hand-signs/hand-ok.svg?raw';
import crownRaw from '../../../../../../assets/icons/social-rewards/social-rewards-vip-crown-king.svg?raw';

const ICONS = {
  pencil: pencilRaw,
  eraser: eraserRaw,
  trophy: trophyRaw,
  'hand-ok': handOkRaw,
  crown: crownRaw,
} as const;

export type IconName = keyof typeof ICONS;

/**
 * Ícones pixelados do pack da raiz. O SVG é embutido (não é conteúdo externo)
 * para herdar `currentColor` e combinar com o texto ao redor.
 */
export function Icon(props: { name: IconName; className?: string }) {
  return (
    <span
      className={`icon${props.className ? ` ${props.className}` : ''}`}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: ICONS[props.name] }}
    />
  );
}
