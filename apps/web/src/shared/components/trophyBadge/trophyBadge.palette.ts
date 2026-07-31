import animationData from '../../assets/trophy.json';

/**
 * A arte da taça é uma só: as variações de metal saem daqui, trocando as duas
 * cores-chave do arquivo antes de entregar a animação ao player. Guardar três
 * JSONs de 110 kB para mudar duas cores seria desperdício.
 */

type Rgb = [number, number, number];

/* Cores gravadas em `assets/trophy.json` — o encaixe do 1º lugar. */
const GOLD_METAL: Rgb = [0.9098, 0.6353, 0]; // #e8a200
const GOLD_ACCENT: Rgb = [0.8, 0.2902, 0]; // #cc4a00

export type TrophyPlace = 1 | 2 | 3;

/* Cada metal é escolhido contra o degrau em que a taça pousa: claro demais
 * some no fundo do próprio degrau. */
const PALETTES: Record<TrophyPlace, { metal: Rgb; accent: Rgb } | null> = {
  1: null, // ouro: o arquivo já vem assim
  2: { metal: [0.5804, 0.6275, 0.7686], accent: [0.302, 0.3373, 0.4745] }, // prata
  3: { metal: [0.6627, 0.3765, 0.1725], accent: [0.4353, 0.2275, 0.0706] }, // bronze
};

/*
 * O lottie-web reescreve a animação que recebe — troca arrays por objetos com
 * métodos para acelerar o render. Congelamos o arquivo em texto antes de
 * qualquer carregamento e servimos sempre uma cópia nova: sem isso o segundo
 * troféu recebe os restos do primeiro.
 */
const PRISTINE = JSON.stringify(animationData);

const near = (a: number, b: number) => Math.abs(a - b) < 0.02;
const matches = (color: unknown, rgb: Rgb): color is number[] =>
  Array.isArray(color) && rgb.every((value, index) => near(color[index] as number, value));

function swap(node: unknown, metal: Rgb, accent: Rgb) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) return node.forEach((item) => swap(item, metal, accent));

  const shape = node as { ty?: string; c?: { k?: unknown } };
  if ((shape.ty === 'fl' || shape.ty === 'st') && shape.c) {
    const color = shape.c.k;
    if (matches(color, GOLD_METAL)) shape.c.k = [...metal, ...color.slice(3)];
    else if (matches(color, GOLD_ACCENT)) shape.c.k = [...accent, ...color.slice(3)];
  }

  Object.values(node).forEach((value) => swap(value, metal, accent));
}

/** Cópia intocada da animação, já no metal do lugar pedido. */
export function trophyForPlace(place: TrophyPlace): unknown {
  const animation = JSON.parse(PRISTINE);
  const palette = PALETTES[place];

  if (palette) swap(animation, palette.metal, palette.accent);

  return animation;
}
