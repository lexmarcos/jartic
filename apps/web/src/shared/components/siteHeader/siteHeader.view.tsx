import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

export type SiteHeaderProps = {
  tagline?: ReactNode;
  linkToHome?: boolean;
};

/**
 * A arte da logo é um PNG quadrado com muita área transparente em volta.
 * O recorte útil vive em (159, 258)–(877, 622) de 1024x1024; o CSS de
 * .site-header__logo enquadra exatamente essa faixa.
 */
const logo = (
  <span className="site-header__logo">
    <img
      className="site-header__logo-art"
      src="/logo.png"
      alt="Jartic"
      width={1024}
      height={1024}
      decoding="async"
    />
  </span>
);

export function SiteHeaderView(props: SiteHeaderProps) {
  return (
    <header className="site-header">
      {props.linkToHome ? (
        <Link
          className="site-header__logo-link"
          to="/"
          aria-label="Voltar para a página inicial"
        >
          {logo}
        </Link>
      ) : (
        logo
      )}
      {props.tagline ? <p className="site-header__tagline">{props.tagline}</p> : null}
    </header>
  );
}
