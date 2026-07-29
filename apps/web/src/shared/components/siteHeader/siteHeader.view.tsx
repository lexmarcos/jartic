import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

export type SiteHeaderProps = {
  tagline?: ReactNode;
  linkToHome?: boolean;
};

/* width/height são os do arquivo: reservam o espaço antes da arte carregar. */
const logo = (
  <img
    className="site-header__logo"
    src="/logo.png"
    alt="Jartic"
    width={730}
    height={369}
    decoding="async"
  />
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
