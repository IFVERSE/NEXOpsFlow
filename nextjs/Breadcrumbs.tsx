import { breadcrumbJsonLd } from './examtice-seo';

export function Breadcrumbs({ trail }: { trail: Parameters<typeof breadcrumbJsonLd>[0] }) {
  return (
    <nav aria-label="Breadcrumb">
      <ol>
        {trail.map(({ name, path }, index) => (
          <li key={path}>
            {index === trail.length - 1
              ? <span aria-current="page">{name}</span>
              : <a href={path}>{name}</a>}
          </li>
        ))}
      </ol>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: breadcrumbJsonLd(trail) }} />
    </nav>
  );
}
