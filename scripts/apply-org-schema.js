#!/usr/bin/env node
/**
 * Add structured data to CAPHE org / membership / resource pages (PRD §6.2, Clusters C & E).
 * Marker-guarded + idempotent. Facts are drawn from the pages themselves and from
 * data/events.json — no fabricated prices (professional membership lists no price,
 * so its Offer omits a price rather than inventing one).
 * Run: node scripts/apply-org-schema.js [--check]
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const PUBLIC = path.join(ROOT, 'public');
const BASE = 'https://www.caphegroup.org';

const ORG = {
  '@type': ['Organization', 'EducationalOrganization'],
  name: 'California Association of Public Health Economists',
  alternateName: 'CAPHE',
  url: BASE,
  email: 'info@caphegroup.org',
  foundingDate: '2024',
  areaServed: { '@type': 'AdministrativeArea', name: 'California' },
  logo: { '@type': 'ImageObject', url: `${BASE}/assets/images/logo.png` },
  sameAs: [
    'https://www.linkedin.com/company/california-association-of-public-health-economists/',
    'https://bsky.app/profile/caphegroup.org',
  ],
};

function breadcrumb(trail) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: trail.map((t, i) => ({
      '@type': 'ListItem', position: i + 1, name: t.name, item: `${BASE}${t.path}`,
    })),
  };
}

function graph(nodes) {
  return { '@context': 'https://schema.org', '@graph': nodes };
}

function pastEvents() {
  const events = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'events.json'), 'utf8')).events || [];
  const today = '2026-06-08';
  return events.filter(e => e.date < today).map(e => ({
    '@type': 'Event',
    name: e.title,
    startDate: e.date,
    eventAttendanceMode: 'https://schema.org/OnlineEventAttendanceMode',
    eventStatus: 'https://schema.org/EventScheduled',
    ...(e.description ? { description: e.description } : {}),
    organizer: { '@type': 'Organization', name: 'CAPHE', url: BASE },
    ...(e.recording_url ? { recordedIn: { '@type': 'VideoObject', name: e.title, uploadDate: e.date, url: e.recording_url } } : {}),
  }));
}

// page → schema nodes
const PAGES = {
  'membership.html': () => graph([
    ORG,
    breadcrumb([{ name: 'Home', path: '/' }, { name: 'Membership', path: '/membership' }]),
  ]),
  'membership/community.html': () => graph([
    breadcrumb([{ name: 'Home', path: '/' }, { name: 'Membership', path: '/membership' }, { name: 'Community', path: '/membership/community' }]),
    {
      '@type': 'Offer', name: 'CAPHE Community Membership', category: 'Community Membership',
      price: '0', priceCurrency: 'USD', availability: 'https://schema.org/InStock',
      eligibleRegion: { '@type': 'AdministrativeArea', name: 'California' },
      offeredBy: ORG,
    },
  ]),
  'membership/professional.html': () => graph([
    breadcrumb([{ name: 'Home', path: '/' }, { name: 'Membership', path: '/membership' }, { name: 'Professional', path: '/membership/professional' }]),
    {
      '@type': 'Offer', name: 'CAPHE Professional Membership', category: 'Professional Membership',
      priceCurrency: 'USD', availability: 'https://schema.org/InStock',
      eligibleRegion: { '@type': 'AdministrativeArea', name: 'California' },
      offeredBy: ORG,
    },
  ]),
  'programs.html': () => graph([
    ORG,
    breadcrumb([{ name: 'Home', path: '/' }, { name: 'Programs', path: '/programs' }]),
  ]),
  'peer-review.html': () => graph([
    breadcrumb([{ name: 'Home', path: '/' }, { name: 'Peer Review', path: '/peer-review' }]),
    { '@type': 'Service', name: 'CAPHE Peer Review Sessions', serviceType: 'Academic peer review', provider: ORG, areaServed: { '@type': 'AdministrativeArea', name: 'California' } },
  ]),
  'contact.html': () => graph([
    { ...ORG, contactPoint: { '@type': 'ContactPoint', email: 'info@caphegroup.org', contactType: 'general inquiries' } },
    breadcrumb([{ name: 'Home', path: '/' }, { name: 'Contact', path: '/contact' }]),
  ]),
  'resources.html': () => graph([
    breadcrumb([{ name: 'Home', path: '/' }, { name: 'Resources', path: '/resources' }]),
    {
      '@type': 'CollectionPage', name: 'Learn & Research', url: `${BASE}/resources`,
      isPartOf: { '@type': 'WebSite', name: 'CAPHE', url: BASE },
      mainEntity: {
        '@type': 'ItemList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Case Studies', url: `${BASE}/case-studies` },
          { '@type': 'ListItem', position: 2, name: 'Access Explorer', url: `${BASE}/tools/access-explorer` },
          { '@type': 'ListItem', position: 3, name: 'CHW County Briefing', url: `${BASE}/tools/chw-county-story` },
          { '@type': 'ListItem', position: 4, name: 'Health Economics Data Sources', url: `${BASE}/resources/health-economics-data-sources` },
        ],
      },
    },
  ]),
  'past-events.html': () => graph([
    breadcrumb([{ name: 'Home', path: '/' }, { name: 'Past Events', path: '/past-events' }]),
    { '@type': 'ItemList', name: 'CAPHE Past Events', itemListElement: pastEvents().map((ev, i) => ({ '@type': 'ListItem', position: i + 1, item: ev })) },
  ]),
};

function renderWithSchema(html, obj) {
  const block = `<!-- schema:org:start -->\n<script type="application/ld+json">\n${JSON.stringify(obj, null, 2)}\n</script>\n<!-- schema:org:end -->`;
  const re = /<!-- schema:org:start -->[\s\S]*?<!-- schema:org:end -->/;
  if (re.test(html)) return html.replace(re, block);
  const at = html.search(/<\/head>/i);
  return html.slice(0, at) + block + '\n' + html.slice(at);
}

const checkOnly = process.argv.includes('--check');
const drifted = [];

for (const [file, fn] of Object.entries(PAGES)) {
  const full = path.join(PUBLIC, file);
  const current = fs.readFileSync(full, 'utf8');
  const expected = renderWithSchema(current, fn());
  if (checkOnly) {
    if (current !== expected) {
      drifted.push(file);
    }
  } else {
    if (current !== expected) {
      fs.writeFileSync(full, expected, 'utf8');
    }
    console.log(`  OK ${file}`);
  }
}

if (checkOnly) {
  if (drifted.length > 0) {
    console.error(`Organization schema drift detected in: ${drifted.join(', ')}`);
    process.exit(1);
  }
  console.log(`Verified org schema in ${Object.keys(PAGES).length} pages (0 drift).`);
} else {
  console.log(`Injected org schema into ${Object.keys(PAGES).length} pages.`);
}
