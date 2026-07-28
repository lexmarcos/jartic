import { Link } from 'react-router-dom';

export type SiteHeaderProps = {
  tagline?: string;
  linkToHome?: boolean;
};

const logo = (
  <img
    className="site-header__logo"
    src="/logo.png"
    alt="Jartic"
    width={420}
    height={420}
    decoding="async"
  />
);

export function SiteHeaderView(props: SiteHeaderProps) {
  return (
    <header className="site-header">
      {props.linkToHome ? (
        <Link to="/" aria-label="Voltar para a página inicial">
          {logo}
        </Link>
      ) : (
        logo
      )}
      {props.tagline ? <p className="site-header__tagline">{props.tagline}</p> : null}
    </header>
  );
}
