'use strict';
const fs = require('fs');
const path = require('path');

const REPO = path.join(__dirname, '..');
const AE_PATH = path.join(REPO, 'public/tools/access-explorer/index.html');
const CHW_PATH = path.join(REPO, 'data/chw_county_benchmarks_2024.json');
const POP_PATH = path.join(REPO, 'data/california_counties.json');
const OUT_PATH = path.join(REPO, 'public/tools/chw-county-story/index.html');
const { computeFk } = require(path.join(REPO, 'scripts/check_reading_level.js'));

const aeHtml = fs.readFileSync(AE_PATH, 'utf8');
const chwData = JSON.parse(fs.readFileSync(CHW_PATH, 'utf8'));
const popData = JSON.parse(fs.readFileSync(POP_PATH, 'utf8'));

function computeCountyRoleCostsFromWage(key, weeklyWage) {
  const stateWage = 1772;
  let base;
  if (key === 'San Francisco' || key === 'San Mateo') base = 64000;
  else if (key === 'Santa Clara') base = 59000;
  else base = Math.max(48000, Math.round((54000 * (0.65 + 0.35 * (weeklyWage / stateWage))) / 100) * 100);
  const benefits = Math.round(0.35 * base);
  const supervision = Math.round(19000 * (base / 59000));
  const directSubtotal = base + benefits + supervision + 4000;
  const loaded = Math.round(directSubtotal * 1.10);
  return {
    chw_base_salary: base,
    chw_hourly_wage: Number((base / 2080).toFixed(2)),
    chw_loaded_cost: loaded,
    chw_ongoing_cost: loaded - 2350,
    chw_promotora_cost: loaded - 5250
  };
}

for (const [k, row] of Object.entries(chwData.counties)) {
  Object.assign(row, computeCountyRoleCostsFromWage(k, row.allind_weekly_wage_2024));
}

const totalCensusPop = Object.values(popData).reduce((s, c) => s + (c.population || 0), 0);
const PV_2YR = (1 / 1.03) + (1 / Math.pow(1.03, 2));

function fmtInt(n) {
  return Math.round(n).toLocaleString('en-US');
}

function pqiColor(c) {
  if (c.pqi90_count === 0) return '#E2E8F0';
  const r = c.pqi90_rate;
  if (r < 750) return '#FDE68A';
  if (r < 1000) return '#F59E0B';
  if (r < 1200) return '#D97706';
  return '#9A3412';
}

function costColor(v) {
  if (v <= 92684) return '#BFDBFE';
  if (v < 99000) return '#60A5FA';
  if (v < 105000) return '#2563EB';
  if (v < 115000) return '#0041A5';
  return '#002255';
}

// 1. Extract 58 county SVG paths + compute centroids in 800x947 map space
const countyPaths = [];
const mapCentroids = {};
for (const m of aeHtml.matchAll(/<path\s+d="([^"]+)"\s+id="([^"]+)"\s+data-county="([^"]+)"\/>/g)) {
  const [, d, id, name] = m;
  const c = chwData.counties[name];
  if (!c) throw new Error('Missing county in benchmark JSON: ' + name);
  const nums = d.match(/-?\d+(?:\.\d+)?/g).map(Number);
  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
  for (let i = 0; i < nums.length; i += 2) {
    const x = nums[i], y = nums[i + 1];
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
  }
  mapCentroids[name] = {
    cx: Number(((minX + maxX) / 2).toFixed(1)),
    cy: Number(((minY + maxY) / 2).toFixed(1))
  };
  const fill = costColor(c.chw_loaded_cost);
  const visitHrs = Math.round(c.chw_loaded_cost / 53.32);
  const aria = `${name} County: $${fmtInt(c.chw_loaded_cost)} modeled loaded worker cost (${fmtInt(visitHrs)} 1-on-1 visit hrs/yr at $26.66)`;
  countyPaths.push(
    `                        <path d="${d}" id="${id}" data-county="${name}" style="fill:${fill};" tabindex="0" role="button" aria-pressed="false" aria-label="${aria}"/>`
  );
}
if (countyPaths.length !== 58) {
  throw new Error('Expected 58 paths, got ' + countyPaths.length);
}

// 2. Verify Tab 1 modeled break-even visit-hour constants against chw_county_benchmarks_2024.json (observed $26.66 per 30m = $53.32/hr)
const RURAL_VISIT_HRS = Math.round(chwData.counties.Butte.chw_loaded_cost / 53.32); // 1,738 hrs/yr ($92,684)
const STATE_VISIT_HRS = Math.round(chwData.counties.STATEWIDE.chw_loaded_cost / 53.32); // 1,945 hrs/yr ($103,719)
const HIGH_VISIT_HRS = Math.round(chwData.counties['San Francisco'].chw_loaded_cost / 53.32); // 2,290 hrs/yr ($122,111)
const ANNUAL_QALY_PER_ADULT = 0.50 * 0.025 + 0.30 * 0.040 + 0.20 * 0.020; // 0.0285/yr
const TWO_YR_QALY_PER_ADULT = Number((ANNUAL_QALY_PER_ADULT * PV_2YR).toFixed(4)); // 0.0545 (from unrounded 0.054534)
const SCEN12_QALYS = Number((55 * TWO_YR_QALY_PER_ADULT).toFixed(2)); // 3.00
const SCEN3_QALYS = Number((75 * TWO_YR_QALY_PER_ADULT).toFixed(2)); // 4.09
const SCEN4_QALYS = Number((150 * TWO_YR_QALY_PER_ADULT).toFixed(2)); // 8.18

// 3. Build Archetype Table Rows deterministically from JSON
const archetypeKeys = [
  'STATEWIDE',
  'San Francisco',
  'San Mateo',
  'Santa Clara',
  'Los Angeles',
  'Sacramento',
  'Fresno',
  'Tulare',
  'Butte'
];

const archetypeRowsHtml = archetypeKeys.map(key => {
  const c = chwData.counties[key];
  const label = key === 'STATEWIDE' ? 'California Statewide' : `${key} County`;
  const visitHrs = Math.round(c.chw_loaded_cost / 53.32);
  const visitUnits = Math.round(c.chw_loaded_cost / 26.66);
  const mcalPct = ((c.medi_cal_adults_2026 / c.adult_pop_2024) * 100).toFixed(1);
  const pqiFmt = Number.isInteger(c.pqi90_rate)
    ? `${c.pqi90_rate.toLocaleString('en-US')}.0`
    : c.pqi90_rate.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const net1 = 107006 - c.chw_loaded_cost;
  const net1Str = `${net1 >= 0 ? '+$' : '-$'}${fmtInt(Math.abs(net1))}`;
  const net2Yr = Math.round(c.chw_promotora_cost * PV_2YR) - Math.round(c.scen4_gross_societal_offset * PV_2YR);
  const icer4 = Math.round(net2Yr / SCEN4_QALYS);
  return `              <tr>
                <th scope="row">${label}</th>
                <td class="num">$${fmtInt(c.chw_loaded_cost)}</td>
                <td class="num">${fmtInt(visitHrs)} hrs (${fmtInt(visitUnits)})</td>
                <td class="num">${mcalPct}% (${fmtInt(c.medi_cal_adults_2026)})</td>
                <td class="num">${pqiFmt} (${fmtInt(c.pqi90_count)})</td>
                <td class="num${net1 < 0 ? ' num-neg' : ''}">${net1Str}</td>
                <td class="num">$${fmtInt(icer4)} / QALY</td>
              </tr>`;
}).join('\n');

// 4. Single source of truth for FAQs (shared by JSON-LD and visible <dl>)
const FAQS = [
  {
    q: 'Why can flat Medi-Cal visit fees not cover a full-time worker?',
    paragraphs: [
      'Medi-Cal pays one flat fee per 30-minute visit across the state, while full-time worker costs rise with local wages. At the same time, Medi-Cal pays $0 for much of the daily care work the job takes. State rules (SPA 22-0001) pay an observed $26.66 per 30-minute 1-on-1 visit (CPT 98960) in all 58 counties. Group visits pay $12.66 per member for 2 to 4 members (CPT 98961) and $9.46 for 5 to 8 members (CPT 98962). Covering modeled full-time role costs ($92,684 to $122,111 per year, not observed payrolls) with $26.66 visits takes 3,477 to 4,580 visits each year. That equals 1,738 to 2,290 visit hours in a 2,080-hour work year. Paid time off, notes, staff check-ins, missed slots, outreach, and travel cut open hours even more.',
      'Strict billing rules also leave much of the work day unpaid. CPT 98960 pays only when a live visit with an enrolled member lasts at least 16 minutes. Short calls under 16 minutes, texts, tasks without the member there, missed visits, home travel, and denied Medi-Cal sign-ups all pay $0. Newer codes G0019 and add-on G0022 (SPA 25-0016) pay for monthly help only after a doctor visit, a care plan, and at least 31 logged minutes in the month. On a 75-patient clinic panel, modeled 1-on-1 claims reach $39,110 under CPT 98960 (1,467 visits), and eligible patient-months can bill higher under G0019 with same-month G0022. Outside clinics, modeled CPT 98960 claims bring in $5,679 to $8,531 for home care after a stay (213 to 320 visits). Outreach brings in $2,853 to $5,332 (107 to 200 visits).',
      'To model county costs, CAPHE starts with an assumed $54,000 base wage and scales it by observed 2024 BLS county weekly wages ($932 to $3,789; $1,772 statewide). The wage rule is 0.65 + 0.35 * (county wage / $1,772). Base pay runs from a $48,000 minimum in 36 lower-wage counties up to $59,000 in Santa Clara and $64,000 in San Francisco and San Mateo. Statewide direct cost adds $54,000 base pay, $18,900 for benefits (35%), $17,390 for staff oversight, and $4,000 for training and gear, or $94,290 total. Adding 10% shared overhead ($9,429) gives $103,719 statewide and $92,684 in the 36 lower-wage counties. At the $64,000 cap, $111,010 direct cost plus $11,101 overhead gives $122,111.'
    ]
  },
  {
    q: 'Why do Year-1 stay savings and two-year health gains sit in separate budgets?',
    paragraphs: [
      'They stay separate because Year-1 care bills and two-year health gains track different things and go to different groups. Year-1 Medi-Cal visit fees pay cash to the clinic or group that hires the worker. Fewer emergency trips and hospital stays save money and free up beds for Medi-Cal health plans and risk-bearing hospitals. A clinic paid per visit does not keep those hospital savings.',
      'By contrast, Quality-Adjusted Life Years (QALYs) measure multi-year health gains for people, where 1 QALY equals one full year in good health. Adding a dollar value for two-year QALYs onto Year-1 visit fees or stay savings would count gains twice. It would also mix resident health gains with clinic cash flow. Instead, CAPHE checks cost per QALY in a separate two-year budget. That budget discounts ongoing worker pay ($98,469 a year), bed and broad cost offsets, and assumed QALY gains at 3% per year.'
    ]
  },
  {
    q: 'Which counties see the highest rates of preventable adult stays?',
    paragraphs: [
      'Northern rural and Central Valley counties have the highest rates of preventable adult hospital stays in the state. In 2024 state HCAI PQI 90 records, Butte led with 1,579.6 stays per 100,000 adults. Yuba (1,445.3), Glenn (1,368.2), Shasta (1,352.8), Sutter (1,332.2), and Fresno (1,301.4) came next. PQI 90 counts adult stays for illnesses like high blood sugar, heart failure, asthma, and high blood pressure. Timely clinic care and daily help at home can often prevent these stays.',
      'Across all 58 counties, state records list 279,905 preventable stays among 31,012,717 adults in 2024. PQI 90 and PQI 92 counts under 11 are suppressed in Alpine and Sierra. Statewide stays run 902.5 per 100,000 adults, with 21 counties above 1,000. Five of those six top-rate counties sit at the $92,684 minimum for modeled worker cost, and Yuba sits near it at $94,155. Coastal counties face much higher pay costs even though their preventable stay rates are lower.'
    ]
  },
  {
    q: 'Why do other Medi-Cal programs not pay for broad CHW roles on their own?',
    paragraphs: [
      'Each Medi-Cal program limits who qualifies, who can bill, or which groups can join. Because of those rules, none of them fund broad CHW jobs on their own. Federal rules bar Medi-Cal claims for people without coverage. Clinic laws also limit bundled clinic visit rates (FQHC PPS) to licensed doctors, nurses, and therapists. As a result, a CHW visit at a standard clinic adds $0 in new bundled pay without a formal rate change. On codes G0019 and G0022, the rule for a prior doctor visit and care plan sits in the national Medicare code text. State staff cannot waive that rule alone.',
      'Medi-Cal\'s three sister programs also set strict limits instead of replacing flat visit fees ($26.66 one-on-one; $12.66 or $9.46 per member in groups). CalAIM Enhanced Care Management (ECM) serves only high-need groups, and its plan rates do not track local wages. County outreach and case programs (CMAA and TCM) require a public agency to put up local public matching funds first. Private clinics and nonprofits cannot bill CMAA or TCM on their own. County mental health rate tiers (BHPR) apply only to certified Peer Support workers in county mental health plans, which exclude CHW care.'
    ]
  },
  {
    q: 'How does Medi-Cal CHW pay compare with other states, and what data build this page?',
    paragraphs: [
      'California joined most reporting states when it started paying for CHW care under SPA 22-0001 on July 1, 2022. In KFF\'s 22nd state Medicaid survey, 29 of 48 states reported paying for CHW care by that date. Like most state fee-for-service CHW benefits, Medi-Cal set flat statewide 30-minute fees ($26.66 one-on-one; $12.66 or $9.46 in groups). It did not scale pay to county wages or fund full-time outreach jobs.',
      'Every county number on this page keeps observed public data separate from model inputs. Four public sources supply the observed data. Those are 2024 HCAI PQI 90 hospital stays, 2024 BLS QCEW county weekly wages ($932 to $3,789; $1,772 statewide), 2026 DHCS Medi-Cal counts, and 2020 U.S. Census counts. CAPHE pairs those public records and DHCS fee rates with BLS-scaled $48,000 to $64,000 base pay and modeled $92,684 to $122,111 loaded CHW role costs. Caseload options then apply IMPaCT-informed stay drops and labeled QALY weights.'
    ]
  }
];

const faqJsonLdEntities = FAQS.map(item => ({
  '@type': 'Question',
  name: item.q,
  acceptedAnswer: {
    '@type': 'Answer',
    text: item.paragraphs.join(' ')
  }
}));

const faqDlHtml = FAQS.map(item => `          <div>
            <dt>${item.q}</dt>
            <dd>
${item.paragraphs.map(p => `              <p>${p}</p>`).join('\n')}
            </dd>
          </div>`).join('\n');

let html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <!-- Google tag (gtag.js) -->
  <script async src="https://www.googletagmanager.com/gtag/js?id=G-E1LG1N11QE"></script>
  <script>
    window.dataLayer = window.dataLayer || [];
    function gtag(){dataLayer.push(arguments);}
    gtag('js', new Date());
    gtag('config', 'G-E1LG1N11QE');
  </script>
  <title>Medi-Cal Per-Visit CHW Reimbursement &amp; County Pay | CAPHE</title>
  <meta name="description" content="Compare 58-county modeled Community Health Worker costs, flat $26.66 Medi-Cal visit rates, unbilled tasks, hospital stays, and separate budgets.">
  <meta name="author" content="CAPHE - California Association of Public Health Economists">
  <link rel="icon" type="image/png" href="/assets/images/logo-icon.png">
  <link rel="canonical" href="https://www.caphegroup.org/tools/chw-county-story">
  <!-- Open Graph -->
  <meta property="og:type" content="article">
  <meta property="og:url" content="https://www.caphegroup.org/tools/chw-county-story">
  <meta property="og:title" content="Medi-Cal Per-Visit Reimbursement Cannot Sustain Full-Time Community Health Worker Roles">
  <meta property="og:description" content="Compare 58-county modeled Community Health Worker costs, flat $26.66 Medi-Cal visit rates, unbilled tasks, hospital stays, and separate budgets.">
  <meta property="og:image" content="https://www.caphegroup.org/assets/images/og-image.png">
  <meta property="og:site_name" content="CAPHE - California Association of Public Health Economists">
  <meta property="og:locale" content="en_US">
  <!-- Twitter Card -->
  <meta name="twitter:card" content="summary_large_image">
  <meta property="twitter:title" content="Medi-Cal Per-Visit Reimbursement Cannot Sustain Full-Time Community Health Worker Roles">
  <meta name="twitter:description" content="Compare 58-county modeled Community Health Worker costs, flat $26.66 Medi-Cal visit rates, unbilled tasks, hospital stays, and separate budgets.">
  <meta name="twitter:image" content="https://www.caphegroup.org/assets/images/og-image.png">

  <script type="application/ld+json">
  {
    "@context": "https://schema.org",
    "@type": "Article",
    "headline": "Medi-Cal Per-Visit Reimbursement Cannot Sustain Full-Time Community Health Worker Roles",
    "description": "Compare 58-county modeled Community Health Worker costs, flat $26.66 Medi-Cal visit rates, unbilled tasks, hospital stays, and separate budgets.",
    "url": "https://www.caphegroup.org/tools/chw-county-story",
    "datePublished": "2026-11-23",
    "dateModified": "2026-11-29",
    "inLanguage": "en-US",
    "author": {
      "@type": "Organization",
      "name": "California Association of Public Health Economists",
      "url": "https://www.caphegroup.org"
    },
    "publisher": {
      "@type": "Organization",
      "name": "California Association of Public Health Economists",
      "url": "https://www.caphegroup.org",
      "logo": {
        "@type": "ImageObject",
        "url": "https://www.caphegroup.org/assets/images/logo-icon.png"
      }
    }
  }
  </script>
  <script type="application/ld+json">
  ${JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqJsonLdEntities
  }, null, 2)}
  </script>
  <script type="application/ld+json">
  {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    "itemListElement": [
      { "@type": "ListItem", "position": 1, "name": "Home", "item": "https://www.caphegroup.org" },
      { "@type": "ListItem", "position": 2, "name": "Resources", "item": "https://www.caphegroup.org/resources" },
      { "@type": "ListItem", "position": 3, "name": "CHW County Story", "item": "https://www.caphegroup.org/tools/chw-county-story" }
    ]
  }
  </script>

  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Merriweather:wght@700;800&family=Source+Sans+Pro:wght@400;600;700&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/src/frontend/css/style.css?v=12">
  <style>
    :root {
      --story-navy: #002255;
      --story-blue: #0041A5;
      --story-teal: #0F766E;
      --story-gold: #F9A825;
      --story-ink: #0F172A;
      --story-ink-secondary: #334155;
      --story-muted: #526071;
      --story-bg: #F8FAFC;
      --story-card: #FFFFFF;
      --story-border: #CBD5E1;
      --story-border-soft: #E2E8F0;
      --font-heading: 'Merriweather', Georgia, serif;
      --font-body: 'Source Sans Pro', -apple-system, BlinkMacSystemFont, sans-serif;
    }

    body {
      background-color: var(--story-bg);
      color: var(--story-ink);
      font-family: var(--font-body);
    }

    .skip-link {
      position: absolute;
      left: -9999px;
      top: 0;
      background: var(--story-navy);
      color: #FFFFFF;
      padding: 0.75rem 1.25rem;
      z-index: 2000;
      font-weight: 700;
      text-decoration: underline;
    }
    .skip-link:focus {
      left: 0.75rem;
      top: 0.75rem;
      outline: 3px solid var(--story-gold);
      border-radius: 4px;
    }

    .visually-hidden {
      position: absolute !important;
      width: 1px !important;
      height: 1px !important;
      padding: 0 !important;
      margin: -1px !important;
      overflow: hidden !important;
      clip: rect(0, 0, 0, 0) !important;
      white-space: nowrap !important;
      border: 0 !important;
    }

    main a:focus-visible,
    main button:focus-visible,
    main select:focus-visible,
    main summary:focus-visible,
    .table-scroll-region:focus-visible {
      outline: 3px solid var(--story-blue);
      outline-offset: 2px;
    }

    /* Clean Story Masthead */
    .story-masthead {
      background: linear-gradient(135deg, #002255 0%, #0041A5 100%);
      color: #FFFFFF;
      padding: 1rem 0 1.15rem;
      border-bottom: 3px solid var(--story-gold);
    }
    .sidecar-container,
    .prose-section .container {
      max-width: 1360px;
      margin: 0 auto;
      padding: 0 1.5rem;
    }
    .story-breadcrumb ol {
      list-style: none;
      display: flex;
      flex-wrap: wrap;
      gap: 0.45rem;
      padding: 0;
      margin: 0 0 0.4rem;
      font-size: 0.82rem;
      color: #E2E8F0;
    }
    .story-breadcrumb a {
      color: #FFFFFF;
      text-decoration: underline;
      display: inline-flex;
      align-items: center;
      min-height: 24px;
    }
    .story-breadcrumb li + li::before {
      content: "/";
      margin-right: 0.45rem;
      color: #CBD5E1;
    }
    .story-h1 {
      font-family: var(--font-heading);
      color: #FFFFFF;
      font-size: clamp(1.38rem, 2.25vw, 1.88rem);
      line-height: 1.25;
      margin: 0 0 0.38rem;
      max-width: none;
      overflow-wrap: break-word;
    }
    .story-subtitle {
      color: #F1F5F9;
      font-size: 1rem;
      line-height: 1.48;
      max-width: none;
      margin: 0;
    }

    /* Full-Width Opening Icon-First Role & Billability Infographic */
    .role-infographic-section {
      background: #FFFFFF;
      border-bottom: 1px solid var(--story-border);
      padding: 1.35rem 0 1.5rem;
    }
    .role-head {
      display: block;
      margin-bottom: 0.75rem;
    }
    .role-head h2 {
      font-family: var(--font-heading);
      font-size: clamp(1.12rem, 1.65vw, 1.32rem);
      color: var(--story-ink);
      margin: 0;
      line-height: 1.28;
    }
    .role-head p {
      font-size: 0.96rem;
      color: var(--story-ink-secondary);
      margin: 0.25rem 0 0;
      max-width: none;
      line-height: 1.5;
    }
    .role-svg-frame {
      background: #FFFFFF;
      border: 1px solid var(--story-border-soft);
      border-radius: 12px;
      padding: 0.4rem 0.5rem;
      box-shadow: 0 2px 10px rgba(15, 23, 42, 0.03);
    }
    .role-svg-frame svg {
      display: block;
      width: 100%;
      height: auto;
    }
    .role-context-grid {
      display: flex;
      flex-direction: column;
      gap: 0.6rem;
      margin-top: 0.9rem;
    }
    .role-context-col {
      background: #F8FAFC;
      border: 1px solid var(--story-border-soft);
      border-left: 3px solid var(--story-navy);
      border-radius: 8px;
      padding: 0.65rem 0.95rem;
      font-size: 0.92rem;
      line-height: 1.54;
      color: var(--story-ink-secondary);
    }
    .role-context-col strong {
      color: var(--story-ink);
    }

    /* Provenance Pill Badges */
    .prov-badge {
      display: inline-flex;
      align-items: center;
      gap: 0.28rem;
      font-size: 0.74rem;
      font-weight: 700;
      line-height: 1.25;
      padding: 0.2rem 0.5rem;
      border-radius: 4px;
      white-space: normal;
      flex-wrap: wrap;
      max-width: 100%;
    }
    .prov-observed {
      background: #F1F5F9;
      border: 1px solid #CBD5E1;
      color: #0F172A;
    }
    .prov-assumed {
      background: #F0FDFA;
      border: 1px solid #99F6E4;
      color: #115E59;
    }
    .prov-modeled {
      background: #EFF6FF;
      border: 1px solid #BFDBFE;
      color: #003080;
    }

    .provenance-strip {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.4rem 0.85rem;
      margin: 0 0 0.7rem;
      padding: 0.45rem 0.7rem;
      border: 1px solid var(--story-border-soft);
      border-radius: 6px;
      background: #FFFFFF;
      font-size: 0.76rem;
      line-height: 1.35;
      color: var(--story-muted);
    }
    .provenance-strip .prov-badge {
      margin-right: 0.15rem;
    }

    /* Superscript 24x24px WCAG 2.5.8 hit targets placed strictly AFTER sentence periods */
    main sup a {
      position: relative;
      display: inline-block;
      color: var(--story-blue);
      font-weight: 700;
      text-decoration: underline;
      padding: 0 2px;
      margin: 0 0.18rem 0 0.08rem;
    }
    main sup a + a {
      margin-left: 0.22rem;
    }
    main sup a::after {
      content: "";
      position: absolute;
      top: 50%;
      left: 50%;
      width: 24px;
      height: 24px;
      transform: translate(-50%, -50%);
    }

    /* 5-Tab Horizontal Storybook Section (WAI-ARIA Tabs + Locked Left/Right Spreads) */
    .storybook-section {
      padding: 1.15rem 0 2.15rem;
      scroll-margin-top: 4.75rem;
    }
    .storybook-top-bar {
      display: flex;
      flex-wrap: nowrap;
      align-items: center;
      width: 100%;
      margin-bottom: 0.75rem;
    }
    .storybook-tablist {
      display: flex;
      flex-wrap: nowrap;
      align-items: center;
      gap: 0.4rem;
      width: 100%;
      min-width: 0;
    }
    .story-tab-btn {
      flex: 1 1 0;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-height: 44px;
      min-width: 44px;
      padding: 0.36rem 0.5rem;
      border-radius: 999px;
      border: 1.5px solid var(--story-border);
      background: #FFFFFF;
      color: var(--story-ink-secondary);
      font-family: var(--font-body);
      font-size: 0.82rem;
      font-weight: 700;
      white-space: nowrap;
      cursor: pointer;
      transition: background-color 0.15s, color 0.15s, border-color 0.15s;
    }
    .story-tab-btn:hover {
      background: #EFF6FF;
      border-color: var(--story-blue);
      color: var(--story-ink);
    }
    .story-tab-btn.is-active {
      background: var(--story-navy);
      border-color: var(--story-navy);
      color: #FFFFFF;
      box-shadow: 0 2px 8px rgba(0, 34, 85, 0.18);
    }

    .top-county-picker {
      display: flex;
      flex-wrap: nowrap;
      align-items: center;
      gap: 0.4rem;
      flex-shrink: 0;
    }
    .top-county-picker label {
      font-size: 0.84rem;
      font-weight: 700;
      color: var(--story-ink);
      white-space: nowrap;
    }
    .top-county-select {
      min-height: 44px;
      width: 11.75rem;
      padding: 0.35rem 0.5rem;
      font-family: var(--font-body);
      font-size: 0.83rem;
      font-weight: 600;
      color: var(--story-ink);
      background: #FFFFFF;
      border: 1px solid #94A3B8;
      border-radius: 8px;
      max-width: 100%;
    }
    .btn-clear-county {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-height: 44px;
      min-width: 44px;
      padding: 0.3rem 0.65rem;
      font-size: 0.78rem;
      font-weight: 700;
      background: #EFF6FF;
      color: #003080;
      border: 1px solid #0041A5;
      border-radius: 999px;
      cursor: pointer;
    }
    .btn-clear-county.hidden {
      display: none;
    }

    /* Unified Full-Width Storybook Spread Card */
    .storybook-card {
      background: var(--story-card);
      border: 1px solid var(--story-border);
      border-top: 4px solid var(--story-navy);
      border-radius: 14px;
      padding: 1.05rem 1.35rem 1.15rem;
      box-shadow: 0 8px 24px rgba(15, 23, 42, 0.06);
    }
    .stage-chrome-top {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem 1rem;
      padding-bottom: 0.75rem;
      margin-bottom: 1rem;
      border-bottom: 1px solid var(--story-border-soft);
    }
    .stage-chrome-left {
      flex: 1 1 24rem;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.5rem;
      min-width: 0;
    }
    .stage-step-pill {
      font-size: 0.76rem;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--story-blue);
    }
    .stage-title {
      font-family: var(--font-heading);
      font-size: 1.02rem;
      font-weight: 700;
      color: var(--story-ink);
      margin: 0;
    }

    .storybook-panel {
      display: none;
      animation: sceneFadeIn 0.22s ease-out;
    }
    .storybook-panel.is-active {
      display: block;
    }
    @keyframes sceneFadeIn {
      from { opacity: 0.35; transform: translateY(2px); }
      to { opacity: 1; transform: translateY(0); }
    }
    .storybook-spread {
      display: grid;
      grid-template-columns: minmax(18.75rem, 36%) minmax(0, 64%);
      gap: 1.65rem;
      align-items: start;
    }
    .spread-visual {
      min-width: 0;
    }
    .scene-svg {
      display: block;
      width: 100%;
      height: auto;
      max-height: 480px;
      border-radius: 10px;
      background: #F8FAFC;
    }

    .storybook-footer {
      display: flex;
      flex-wrap: nowrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem 0.75rem;
      margin-top: 1.1rem;
      padding-top: 0.85rem;
      border-top: 1px solid var(--story-border-soft);
    }
    .storybook-nav-btn {
      flex: 0 0 auto;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-height: 44px;
      min-width: 44px;
      padding: 0.45rem 0.9rem;
      border-radius: 8px;
      border: 1.5px solid #94A3B8;
      background: #FFFFFF;
      color: var(--story-ink);
      font-family: var(--font-body);
      font-size: 0.85rem;
      font-weight: 700;
      white-space: nowrap;
      cursor: pointer;
    }
    .storybook-nav-btn:hover:not(:disabled) {
      background: #F1F5F9;
      border-color: var(--story-blue);
    }
    .storybook-nav-btn.storybook-nav-next {
      background: var(--story-blue);
      border-color: var(--story-blue);
      color: #FFFFFF;
    }
    .storybook-nav-btn.storybook-nav-next:hover:not(:disabled) {
      background: var(--story-navy);
      border-color: var(--story-navy);
    }
    .storybook-nav-btn:disabled {
      background: #F1F5F9;
      border-color: #CBD5E1;
      color: var(--story-muted);
      cursor: not-allowed;
    }
    .storybook-footer-center {
      flex: 1 1 auto;
      min-width: 0;
      display: flex;
      flex-wrap: nowrap;
      align-items: center;
      justify-content: center;
      gap: 0.35rem 0.65rem;
      font-size: 0.84rem;
      color: var(--story-ink-secondary);
      white-space: nowrap;
    }
    .storybook-page-indicator {
      font-weight: 700;
      color: var(--story-ink);
      white-space: nowrap;
    }
    .storybook-footer-links {
      display: inline-flex;
      flex-wrap: nowrap;
      align-items: center;
      gap: 0.35rem;
      white-space: nowrap;
    }
    .storybook-footer-links a {
      display: inline-flex;
      align-items: center;
      min-height: 44px;
      padding: 0 0.35rem;
      color: var(--story-blue);
      font-weight: 700;
      text-decoration: underline;
    }

    /* Native rem-Scaled HTML/CSS Visual Cards for Mobile, Tablet & 200% Text-Resize Reflow (<= 48rem) */
    .mvisual-card {
      display: none;
      flex-direction: column;
      gap: 0.65rem;
      background: #F8FAFC;
      border-radius: 10px;
      padding: 0.7rem 0.75rem;
      color: var(--story-ink);
    }
    .mcard-head {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      gap: 0.3rem 0.6rem;
    }
    .mcard-title {
      font-size: 0.92rem;
      font-weight: 800;
      color: var(--story-ink);
      line-height: 1.3;
    }
    .mcard-pill-navy {
      font-size: 0.82rem;
      font-weight: 800;
      color: #003080;
      line-height: 1.3;
    }
    .mbar-group {
      display: flex;
      flex-direction: column;
      gap: 0.22rem;
    }
    .mbar-label-row {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      gap: 0.2rem 0.5rem;
      font-size: 0.83rem;
      font-weight: 700;
      color: var(--story-ink);
      line-height: 1.32;
    }
    .mbar-val {
      font-weight: 800;
      font-variant-numeric: tabular-nums;
      color: var(--story-ink);
    }
    .mgap-solid-track {
      position: relative;
      height: 1.15rem;
      background: #E2E8F0;
      border-radius: 5px;
      overflow: hidden;
    }
    .mgap-solid-track::after {
      content: "";
      position: absolute;
      left: 86.67%;
      top: 0;
      bottom: 0;
      border-left: 2px dashed #0F172A;
      pointer-events: none;
    }
    .mgap-solid-fill {
      height: 100%;
      border-radius: 4px;
      min-width: 1rem;
    }
    .mcard-divider {
      border-top: 1.5px dashed #94A3B8;
      margin: 0.15rem 0;
    }
    .munbilled-heading {
      font-size: 0.86rem;
      font-weight: 800;
      color: var(--story-ink);
      line-height: 1.3;
    }
    .munbilled-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 8.2rem), 1fr));
      gap: 0.45rem;
    }
    .munbilled-item {
      display: flex;
      align-items: center;
      gap: 0.45rem;
      background: #FFFFFF;
      border: 1.2px solid #64748B;
      border-radius: 8px;
      padding: 0.45rem 0.55rem;
      font-size: 0.82rem;
      font-weight: 800;
      color: var(--story-ink);
      line-height: 1.28;
      min-width: 0;
    }
    .munbilled-icon {
      width: 1.55rem;
      height: 1.55rem;
      flex-shrink: 0;
    }
    .mflow-subcard {
      display: flex;
      flex-direction: column;
      gap: 0.42rem;
      background: #FFFFFF;
      border: 1.2px solid #64748B;
      border-radius: 9px;
      padding: 0.65rem 0.72rem;
    }
    .mflow-track {
      height: 1rem;
      background: #E2E8F0;
      border-radius: 4px;
      overflow: hidden;
    }
    .mflow-fill {
      height: 100%;
      border-radius: 3px;
      min-width: 0.3rem;
    }
    .mflow-bridge {
      align-self: center;
      background: #EFF6FF;
      border: 1.3px solid #0041A5;
      color: #003080;
      border-radius: 8px;
      padding: 0.38rem 0.75rem;
      font-size: 0.82rem;
      font-weight: 800;
      text-align: center;
      line-height: 1.3;
    }
    .mcard-shortfall {
      background: #FFF7ED;
      border: 1px solid #FDBA74;
      color: #9A3412;
      border-radius: 6px;
      padding: 0.35rem 0.55rem;
      font-size: 0.85rem;
      font-weight: 800;
      line-height: 1.3;
    }
    .mcard-plannet {
      background: #F0FDFA;
      border: 1px solid #5EEAD4;
      color: #115E59;
      border-radius: 6px;
      padding: 0.35rem 0.55rem;
      font-size: 0.85rem;
      font-weight: 800;
      line-height: 1.3;
    }
    .mcard-plannet.is-negative {
      background: #FFF7ED;
      border-color: #FDBA74;
      color: #9A3412;
    }
    .mcard-divider-navy {
      background: transparent;
      color: #475569;
      border-top: 1px dashed #64748B;
      border-radius: 0;
      padding: 0.35rem 0 0.1rem;
      font-size: 0.78rem;
      font-weight: 700;
      text-align: left;
      line-height: 1.3;
    }
    .mcard-icer-big {
      font-size: 1.04rem;
      font-weight: 800;
      color: #115E59;
      line-height: 1.3;
    }
    .mflow-subcard-alert {
      background: #FFF7ED;
      border: 1.5px solid #C2410C;
    }
    .mrule-pills {
      display: flex;
      flex-wrap: wrap;
      gap: 0.35rem;
    }
    .mrule-pill {
      display: inline-flex;
      align-items: center;
      gap: 0.28rem;
      font-size: 0.82rem;
      font-weight: 700;
      padding: 0.22rem 0.5rem;
      border-radius: 6px;
      line-height: 1.3;
    }
    .mrule-no {
      background: #FFF7ED;
      border: 1.2px solid #C2410C;
      color: #9A3412;
    }
    .mrule-yes {
      background: #F0FDFA;
      border: 1.2px solid #0F766E;
      color: #115E59;
    }
    .mrule-blue {
      background: #EFF6FF;
      border: 1.2px solid #0041A5;
      color: #003080;
    }
    .mrule-warn {
      background: #F1F5F9;
      border: 1.2px solid #94A3B8;
      color: #334155;
    }
    #mobile-rules-card .mrule-pills,
    #mobile-role-card .mrule-pills {
      flex-direction: column;
      gap: 0;
    }
    #mobile-rules-card .mrule-pill,
    #mobile-role-card .mrule-pill {
      display: flex;
      width: 100%;
      background: transparent;
      border: 0;
      border-bottom: 1px solid #E2E8F0;
      border-radius: 0;
      padding: 0.28rem 0;
    }
    #mobile-rules-card .mrule-pill:last-child,
    #mobile-role-card .mrule-pill:last-child {
      border-bottom: 0;
      padding-bottom: 0;
    }
    .mmap-callouts {
      display: none;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 10rem), 1fr));
      gap: 0.45rem;
      margin-bottom: 0.5rem;
    }
    .mmap-chip {
      background: #FFFFFF;
      border: 1.2px solid #64748B;
      border-left: 3.5px solid #0041A5;
      border-radius: 7px;
      padding: 0.4rem 0.58rem;
      font-size: 0.82rem;
      line-height: 1.32;
      color: var(--story-ink);
    }
    .mmap-chip strong {
      display: block;
      font-weight: 800;
      color: var(--story-ink);
    }

    /* Scene 2 (58-County Map) Clean Layout */
    .map-scene-toolbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.32rem;
      margin-bottom: 0.55rem;
    }
    .stage-layer-label {
      font-size: 0.78rem;
      font-weight: 700;
      color: var(--story-muted);
      margin-right: 0.15rem;
    }
    .metric-pill-btn {
      min-height: 34px;
      padding: 0.22rem 0.58rem;
      font-size: 0.78rem;
      font-weight: 700;
      border-radius: 999px;
      border: 1px solid var(--story-border);
      background: #FFFFFF;
      color: var(--story-ink-secondary);
      cursor: pointer;
    }
    .metric-pill-btn.is-active {
      background: var(--story-navy);
      border-color: var(--story-navy);
      color: #FFFFFF;
    }

    .map-canvas-grid {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(196px, 13rem);
      gap: 0.75rem;
      align-items: stretch;
    }
    .map-frame {
      position: relative;
      background: #EFF6FF;
      border-radius: 10px;
      padding: 0.4rem;
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 380px;
    }
    .map-frame svg {
      display: block;
      width: auto;
      max-width: 100%;
      height: auto;
      max-height: 440px;
      margin: 0 auto;
    }
    @media (min-width: 67.5625rem) and (max-height: 53.125rem) {
      .sidecar-stage {
        padding: 0.7rem 0.85rem 0.75rem;
      }
      .scene-svg {
        max-height: 425px;
      }
      .map-frame {
        min-height: 335px;
      }
      .map-frame svg {
        max-height: 380px;
      }
    }

    #ca-counties path {
      fill: #BFDBFE;
      stroke: #475569;
      stroke-width: 0.95px;
      vector-effect: non-scaling-stroke;
      cursor: pointer;
      transition: fill 0.3s ease, opacity 0.2s ease;
    }
    #ca-counties path:hover {
      opacity: 0.85;
    }
    #ca-counties path:focus-visible {
      outline: 3px solid #0041A5;
      outline-offset: 2px;
    }
    #ca-highlights-overlay path {
      vector-effect: non-scaling-stroke;
    }

    .map-skip-link,
    .map-focus-bridge,
    .map-return-link {
      position: absolute;
      left: -9999px;
      top: 0.75rem;
      background: var(--story-blue);
      color: #FFFFFF;
      padding: 0.5rem 0.85rem;
      border: none;
      border-radius: 6px;
      font-family: var(--font-body);
      font-size: 0.85rem;
      font-weight: 700;
      cursor: pointer;
      z-index: 40;
    }
    .map-skip-link:focus,
    .map-focus-bridge:focus,
    .map-return-link:focus {
      position: static;
      display: inline-flex;
      align-items: center;
      min-height: 40px;
      margin: 0.35rem 0;
    }

    .map-tooltip {
      position: absolute;
      background: #0F172A;
      color: #FFFFFF;
      padding: 0.42rem 0.6rem;
      border-radius: 6px;
      font-size: 0.78rem;
      line-height: 1.35;
      pointer-events: none;
      z-index: 25;
      max-width: 196px;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.22);
    }
    .map-tooltip.hidden {
      display: none;
    }

    .map-side-rail {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 0.6rem;
      min-width: 0;
    }
    .map-legend-box {
      background: #F8FAFC;
      border-radius: 8px;
      padding: 0.55rem 0.65rem;
    }
    .legend-heading {
      font-size: 0.76rem;
      font-weight: 700;
      color: var(--story-ink);
      margin-bottom: 0.32rem;
      line-height: 1.25;
    }
    .legend-items {
      display: flex;
      flex-direction: column;
      gap: 0.22rem;
    }
    .legend-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.3rem;
      font-size: 0.74rem;
      color: var(--story-ink-secondary);
      line-height: 1.25;
    }
    .legend-swatch-wrap {
      display: flex;
      align-items: center;
      gap: 0.34rem;
    }
    .legend-swatch {
      width: 12px;
      height: 12px;
      border-radius: 3px;
      border: 1px solid #334155;
      flex-shrink: 0;
    }
    .legend-count {
      font-variant-numeric: tabular-nums;
      color: var(--story-muted);
      font-weight: 700;
      white-space: nowrap;
    }
    .selected-spotlight-box {
      background: #F8FAFC;
      border: 1px solid #CBD5E1;
      border-left: 3px solid #0041A5;
      border-radius: 6px;
      padding: 0.55rem 0.65rem;
      font-size: 0.78rem;
      line-height: 1.42;
      color: #0F172A;
    }
    .selected-spotlight-title {
      display: block;
      font-weight: 700;
      color: #003080;
      font-size: 0.8rem;
      margin-bottom: 0.2rem;
    }

    /* Editorial Story Spread Narrative */
    .story-step {
      min-width: 0;
      background: transparent;
      border-left: 4px solid var(--story-blue);
      padding: 0.35rem 0 0.35rem 1.15rem;
    }
    .step-meta-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.45rem;
      margin-bottom: 0.4rem;
    }
    .storybook-panel .step-meta-row {
      display: none;
    }
    .step-num-tag {
      font-size: 0.76rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--story-blue);
    }
    .story-step h3 {
      font-family: var(--font-heading);
      font-size: 1.2rem;
      line-height: 1.32;
      color: var(--story-ink);
      margin: 0 0 0.5rem;
    }
    .story-step p {
      font-size: 1.02rem;
      line-height: 1.6;
      color: var(--story-ink-secondary);
      margin: 0 0 0.65rem;
    }
    .story-step p.visual-cue {
      margin: 0.45rem 0 0.55rem;
      padding: 0.45rem 0.7rem;
      background: #EFF6FF;
      border-left: 3px solid var(--story-teal);
      border-radius: 0 6px 6px 0;
      font-size: 0.9rem;
      line-height: 1.45;
      color: var(--story-ink);
    }

    /* Quiet Collapsible Technical Details */
    details.tech-details {
      margin-top: 0.5rem;
      border-top: 1px solid var(--story-border-soft);
      padding-top: 0.35rem;
    }
    details.tech-details summary {
      cursor: pointer;
      min-height: 44px;
      display: flex;
      align-items: center;
      font-size: 0.85rem;
      font-weight: 700;
      color: var(--story-blue);
      list-style: none;
    }
    details.tech-details summary::-webkit-details-marker {
      display: none;
    }
    details.tech-details summary::before {
      content: "+ ";
      margin-right: 0.35rem;
      font-weight: 800;
    }
    details.tech-details[open] summary::before {
      content: "\u2212 ";
    }
    .tech-details-body {
      padding: 0.45rem 0 0.25rem;
      font-size: 0.86rem;
      line-height: 1.54;
      color: var(--story-ink-secondary);
    }
    .tech-details-body p {
      font-size: 0.86rem;
      margin: 0 0 0.5rem;
    }
    .tech-details-body p:last-child {
      margin-bottom: 0;
    }

    /* Standalone Full-Width (1,360px) Decluttered County Lookup (Calculator Option 1) */
    .county-studio-section {
      padding: 2rem 0 2.25rem;
      background: #EFF6FF;
      border-top: 2px solid #93C5FD;
      border-bottom: 2px solid #93C5FD;
      scroll-margin-top: 4.5rem;
    }
    .county-studio-card {
      background: #FFFFFF;
      border: 1px solid #93C5FD;
      border-top: 4px solid var(--story-blue);
      border-radius: 14px;
      padding: 1.35rem 1.5rem 1.5rem;
      box-shadow: 0 8px 24px rgba(15, 23, 42, 0.06);
    }
    .studio-header-row {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      justify-content: space-between;
      gap: 0.6rem 1.25rem;
      margin-bottom: 0.85rem;
    }
    .studio-header-row h2 {
      font-family: var(--font-heading);
      font-size: 1.35rem;
      color: var(--story-ink);
      margin: 0 0 0.25rem;
    }
    .studio-header-row p {
      font-size: 0.95rem;
      color: var(--story-ink-secondary);
      margin: 0;
      max-width: none;
      line-height: 1.5;
    }
    .county-lookup-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.65rem 1rem;
      padding: 0.75rem 1rem;
      background: #F8FAFC;
      border: 1px solid var(--story-border-soft);
      border-radius: 10px;
    }
    .county-lookup-bar label {
      font-size: 0.9rem;
      font-weight: 700;
      color: var(--story-ink);
    }
    .county-lookup-bar .control-select {
      flex: 1 1 20rem;
      max-width: 32rem;
    }
    .scenario-controls-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 0.85rem;
      min-width: 0;
    }
    .control-field label {
      display: block;
      font-size: 0.82rem;
      font-weight: 700;
      color: var(--story-ink);
      margin-bottom: 0.25rem;
    }
    .control-select {
      width: 100%;
      max-width: 100%;
      min-height: 44px;
      padding: 0.45rem 0.65rem;
      font-size: 0.9rem;
      font-family: var(--font-body);
      color: var(--story-ink);
      background: #FFFFFF;
      border: 1px solid #94A3B8;
      border-radius: 6px;
    }

    details.scenario-drawer {
      margin-top: 1rem;
      border: 1px solid var(--story-border);
      border-radius: 10px;
      background: #F8FAFC;
      overflow: hidden;
    }
    details.scenario-drawer > summary {
      cursor: pointer;
      min-height: 48px;
      padding: 0.7rem 1rem;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.45rem 1rem;
      font-size: 0.92rem;
      font-weight: 700;
      color: #003080;
      background: #F8FAFC;
      list-style: none;
    }
    details.scenario-drawer > summary::-webkit-details-marker {
      display: none;
    }
    .scenario-drawer-summary-left {
      display: inline-flex;
      align-items: center;
      gap: 0.45rem;
    }
    details.scenario-drawer > summary .drawer-toggle-glyph::before {
      content: "+";
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 1.35rem;
      height: 1.35rem;
      border-radius: 4px;
      background: #DBEAFE;
      color: #003080;
      font-weight: 800;
    }
    details.scenario-drawer[open] > summary .drawer-toggle-glyph::before {
      content: "\u2212";
    }
    details.scenario-drawer[open] > summary {
      border-bottom: 1px solid var(--story-border-soft);
    }
    .scenario-drawer-badges {
      display: inline-flex;
      flex-wrap: wrap;
      gap: 0.35rem;
    }
    .scenario-drawer-body {
      padding: 0.95rem 1rem 1.05rem;
      background: #FFFFFF;
    }
    details.scenario-drawer:not([open]) > .scenario-drawer-body {
      display: none;
    }

    .ledger-box {
      margin-top: 0.85rem;
      background: #F8FAFC;
      border: 1px solid var(--story-border-soft);
      border-radius: 10px;
      padding: 0.85rem 1rem;
    }
    .ledger-box-header {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.4rem;
      margin-bottom: 0.55rem;
    }
    .ledger-box-title {
      font-family: var(--font-heading);
      font-size: 0.92rem;
      font-weight: 700;
      color: var(--story-ink);
      margin: 0;
    }
    .observed-kpi-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 0.65rem;
    }
    .kpi-tile {
      background: #FFFFFF;
      border: 1px solid var(--story-border-soft);
      border-radius: 8px;
      padding: 0.55rem 0.7rem;
      min-width: 0;
    }
    .kpi-label {
      display: block;
      font-size: 0.75rem;
      font-weight: 700;
      color: var(--story-muted);
    }
    .kpi-val {
      display: block;
      font-size: 0.98rem;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
      color: var(--story-ink);
      margin-top: 0.1rem;
    }
    .kpi-sub {
      display: block;
      font-size: 0.76rem;
      color: var(--story-muted);
      margin-top: 0.1rem;
    }

    .assumed-banner {
      margin-top: 0.75rem;
      background: #F8FAFC;
      border: 1px solid #CBD5E1;
      border-left: 3px solid #0F766E;
      border-radius: 6px;
      padding: 0.55rem 0.8rem;
      font-size: 0.85rem;
      color: #0F172A;
      line-height: 1.46;
    }

    .studio-budgets-grid {
      display: grid;
      grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);
      gap: 1rem;
      margin-top: 0.85rem;
      align-items: stretch;
    }
    .studio-budgets-grid > .ledger-box,
    .studio-budgets-grid > .health-ledger-card {
      margin-top: 0;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }

    .bars-svg-wrap {
      overflow-x: auto;
      margin-top: 0.45rem;
    }
    .mobile-ledger-bars {
      display: none;
      flex-direction: column;
      gap: 0.6rem;
      margin-top: 0.5rem;
      background: #FFFFFF;
      border-radius: 6px;
      padding: 0.65rem 0.75rem;
    }
    .mobile-bar-row {
      display: flex;
      flex-direction: column;
      gap: 0.2rem;
    }
    .mobile-bar-top {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 0.25rem;
      font-size: 0.82rem;
      font-weight: 700;
      color: var(--story-ink);
    }
    .mobile-bar-track {
      position: relative;
      height: 1rem;
      background: #E2E8F0;
      border-radius: 4px;
      overflow: hidden;
    }
    .mobile-bar-fill {
      height: 100%;
      border-radius: 3px;
    }

    .health-ledger-card {
      margin-top: 0.65rem;
      background: #F8FAFC;
      border: 1px solid #CBD5E1;
      border-left: 4px solid #0F766E;
      border-radius: 10px;
      padding: 0.85rem 1rem;
    }
    .health-ledger-card.is-outlay {
      background: #F8FAFC;
      border-color: #CBD5E1;
      border-left-color: #0041A5;
    }
    .health-ledger-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 0.6rem;
      margin-top: 0.45rem;
    }

    /* Full-Width (1,360px) Lower Sections & Multi-Column Grids */
    .prose-section {
      padding: 2rem 0;
      border-top: 1px solid var(--story-border);
      background: #FFFFFF;
    }
    .prose-section.alt-bg {
      background: #F8FAFC;
    }
    .prose-section h2 {
      font-size: 1.35rem;
      margin-bottom: 0.55rem;
      color: var(--story-ink);
    }
    details.section-accordion {
      border: 1px solid var(--story-border);
      border-radius: 10px;
      background: #FFFFFF;
      overflow: hidden;
    }
    details.section-accordion > summary.section-accordion-summary {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      min-height: 52px;
      padding: 0.65rem 1rem;
      cursor: pointer;
      list-style: none;
      background: #F8FAFC;
    }
    details.section-accordion > summary.section-accordion-summary::-webkit-details-marker {
      display: none;
    }
    summary.section-accordion-summary::after {
      content: "+";
      flex: 0 0 auto;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 28px;
      height: 28px;
      border-radius: 50%;
      background: #E2E8F0;
      color: var(--story-navy);
      font-size: 1.15rem;
      font-weight: 800;
      line-height: 1;
    }
    details.section-accordion[open] > summary.section-accordion-summary::after {
      content: "\\2212";
    }
    summary.section-accordion-summary:focus-visible {
      outline: 3px solid var(--story-blue);
      outline-offset: 2px;
    }
    .accordion-h2 {
      margin: 0 !important;
      font-size: 1.2rem !important;
    }
    .section-accordion-body {
      padding: 1.15rem 1.25rem 1.3rem;
    }
    #reference-appendix .section-accordion-body {
      padding: 1.45rem 1.65rem 1.8rem;
    }
    details.section-accordion:not([open]) > .section-accordion-body {
      display: none;
    }
    .section-lead {
      font-size: 0.96rem;
      color: var(--story-ink-secondary);
      max-width: 74ch;
      margin-bottom: 1.1rem;
      line-height: 1.62;
    }
    .appendix-lead-group {
      display: flex;
      flex-direction: column;
      gap: 1rem;
      max-width: 72ch;
      margin-bottom: 1.7rem;
    }
    .appendix-lead-group p {
      margin: 0;
      font-size: 0.96rem;
      line-height: 1.66;
      color: var(--story-ink-secondary);
      overflow-wrap: anywhere;
    }
    .appendix-lead-cta {
      display: inline-flex;
      align-items: center;
      margin-top: 0.1rem;
      font-weight: 700;
      font-size: 0.95rem;
      color: var(--story-blue);
      text-decoration: underline;
    }
    .appendix-subheading {
      font-family: var(--font-heading);
      font-size: 1.04rem;
      font-weight: 700;
      color: var(--story-ink);
      margin: 1.6rem 0 0.75rem;
      line-height: 1.35;
    }
    .answer-summary-section {
      padding: 1rem 0 0.35rem;
      background: #F8FAFC;
    }
    .answer-summary-card {
      background: #FFFFFF;
      border: 1px solid var(--story-border);
      border-left: 4px solid var(--story-blue);
      border-radius: 0 8px 8px 0;
      padding: 0.85rem 1.15rem 0.95rem;
    }
    .answer-eyebrow {
      display: block;
      font-family: var(--font-heading);
      font-size: 0.76rem;
      font-weight: 800;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--story-navy);
      margin: 0 0 0.35rem;
    }
    .answer-summary-card .answer-block {
      background: transparent;
      border: 0;
      border-radius: 0;
      padding: 0;
      margin: 0;
    }
    .rules-acronym-note {
      margin: 0.55rem 0 0;
      padding: 0.45rem 0.65rem;
      background: #F8FAFC;
      border-top: 1px solid var(--story-border-soft);
      border-radius: 6px;
      font-size: 0.78rem;
      line-height: 1.45;
      color: var(--story-ink-secondary);
    }
    .answer-block {
      background: #F1F5F9;
      border-left: 4px solid var(--story-blue);
      border-radius: 0 8px 8px 0;
      padding: 0.95rem 1.15rem;
      font-size: 0.95rem;
      line-height: 1.58;
      color: var(--story-ink);
      margin: 0 0 1rem;
      max-width: none;
    }
    ul.appendix-summary-list {
      list-style: none;
      padding: 0;
      margin: 0 0 1.65rem;
      background: #FFFFFF;
      border: 1px solid var(--story-border);
      border-radius: 10px;
      overflow: hidden;
    }
    ul.appendix-summary-list li {
      display: grid;
      grid-template-columns: minmax(16.5rem, 19.5rem) minmax(0, 68ch);
      gap: 0.35rem 1.5rem;
      align-items: baseline;
      padding: 0.95rem 1.25rem;
      border-bottom: 1px solid var(--story-border);
      font-size: 0.93rem;
      line-height: 1.6;
      color: var(--story-ink-secondary);
      overflow-wrap: anywhere;
    }
    ul.appendix-summary-list li > * {
      min-width: 0;
      overflow-wrap: anywhere;
    }
    ul.appendix-summary-list li:nth-child(even) {
      background: #F8FAFC;
    }
    ul.appendix-summary-list li:last-child {
      border-bottom: 0;
    }
    ul.appendix-summary-list li strong {
      color: var(--story-navy);
      font-variant-numeric: tabular-nums;
      line-height: 1.42;
    }
    .provenance-legend {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 1.15rem;
      margin: 0 0 1.75rem;
      align-items: stretch;
    }
    .provenance-item {
      display: flex;
      flex-direction: column;
      background: #FFFFFF;
      border: 1px solid var(--story-border);
      border-top: 3px solid #475569;
      border-radius: 10px;
      padding: 1.1rem 1.25rem 1.2rem;
      font-size: 0.91rem;
      line-height: 1.62;
      color: var(--story-ink-secondary);
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .provenance-item > * {
      min-width: 0;
      max-width: 100%;
      overflow-wrap: anywhere;
    }
    .provenance-item:nth-child(2) {
      border-top-color: #0D9488;
    }
    .provenance-item:nth-child(3) {
      border-top-color: #0041A5;
    }
    .prov-item-head {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 0.42rem;
      margin-bottom: 0.65rem;
      padding-bottom: 0.6rem;
      border-bottom: 1px solid var(--story-border-soft);
    }
    .prov-item-head strong {
      color: var(--story-ink);
      font-size: 0.93rem;
      line-height: 1.38;
    }
    .prov-item-body {
      display: block;
    }
    .provenance-item .prov-badge {
      margin: 0;
    }
    .appendix-reconciliation {
      margin-top: 1.75rem;
      padding-top: 1.5rem;
      border-top: 1px solid var(--story-border);
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 0.9rem 1.15rem;
      align-items: stretch;
    }
    .appendix-reconciliation .appendix-subheading {
      grid-column: 1 / -1;
      margin: 0 0 0.15rem;
    }
    .appendix-reconciliation p {
      margin: 0;
      padding: 0.95rem 1.15rem;
      background: #FFFFFF;
      border: 1px solid var(--story-border);
      border-radius: 8px;
      max-width: none;
      font-size: 0.9rem;
      line-height: 1.62;
      color: var(--story-ink-secondary);
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .appendix-reconciliation p strong {
      display: block;
      margin-bottom: 0.28rem;
      color: var(--story-ink);
      font-size: 0.93rem;
      line-height: 1.4;
    }

    ol.policy-layers-list {
      margin: 0.35rem 0 0;
      padding-left: 1.35rem;
      display: flex;
      flex-direction: column;
      gap: 0.65rem;
      font-size: 0.88rem;
      line-height: 1.54;
      color: var(--story-ink-secondary);
    }
    ol.policy-layers-list li strong {
      color: var(--story-ink);
    }

    .table-scroll-region {
      overflow-x: auto;
      border: 1px solid var(--story-border);
      border-radius: 8px;
      background: #FFFFFF;
    }
    table.ledger-table {
      width: 100%;
      min-width: 760px;
      border-collapse: collapse;
      font-size: 0.89rem;
    }
    table.ledger-table caption {
      text-align: left;
      padding: 0.72rem 1rem;
      font-weight: 700;
      color: var(--story-ink);
      background: #F8FAFC;
      border-bottom: 1px solid var(--story-border);
    }
    table.ledger-table th,
    table.ledger-table td {
      padding: 0.62rem 0.82rem;
      text-align: left;
      border-bottom: 1px solid #CBD5E1;
      vertical-align: top;
      line-height: 1.42;
    }
    table.ledger-table thead th {
      background: #003080;
      color: #FFFFFF;
      font-weight: 700;
      font-size: 0.8rem;
    }
    table.ledger-table thead th:first-child,
    table.ledger-table tbody th[scope="row"] {
      position: sticky;
      left: 0;
      z-index: 2;
      box-shadow: 1px 0 0 var(--story-border);
    }
    table.ledger-table tbody th[scope="row"] {
      font-weight: 700;
      color: var(--story-ink);
      background: #F8FAFC;
    }
    #archetype-ledger-table tbody tr:first-child th,
    #archetype-ledger-table tbody tr:first-child td {
      border-bottom: 2px solid var(--story-border);
      background: #F1F5F9;
    }
    table.ledger-table td.num,
    table.ledger-table th.num {
      text-align: right;
      font-variant-numeric: tabular-nums;
    }
    table.ledger-table td.num-neg {
      color: #9A3412;
      font-weight: 700;
    }

    dl.faq-dl {
      display: block;
      column-count: 2;
      column-gap: 1.35rem;
      max-width: none;
    }
    dl.faq-dl > div {
      break-inside: avoid;
      margin-bottom: 1.1rem;
      background: #F8FAFC;
      border: 1px solid var(--story-border-soft);
      border-radius: 10px;
      padding: 0.95rem 1.1rem;
    }
    dl.faq-dl dt {
      font-family: var(--font-heading);
      font-size: 0.98rem;
      font-weight: 700;
      color: var(--story-ink);
      margin-bottom: 0.35rem;
      line-height: 1.35;
    }
    dl.faq-dl dd {
      margin: 0;
      padding: 0;
      border: 0;
      font-size: 0.92rem;
      line-height: 1.56;
      color: var(--story-ink-secondary);
    }
    dl.faq-dl dd p {
      margin: 0;
      font-size: inherit;
      line-height: inherit;
      color: inherit;
    }
    dl.faq-dl dd p + p {
      margin-top: 0.65rem;
    }

    ol.endnotes-list {
      padding-left: 1.35rem;
      max-width: none;
      column-count: 2;
      column-gap: 2.5rem;
      font-size: 0.87rem;
      line-height: 1.54;
      color: var(--story-ink-secondary);
    }
    ol.endnotes-list li {
      break-inside: avoid;
      margin-bottom: 0.7rem;
    }
    ol.endnotes-list a {
      color: var(--story-blue);
      text-decoration: underline;
      font-weight: 600;
      overflow-wrap: anywhere;
    }
    ol.endnotes-list a[href^="#fnref-"] {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 28px;
      min-height: 28px;
      padding: 0 0.3rem;
      border-radius: 4px;
    }
    .related-tools-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 0.75rem 1.5rem;
      list-style: none;
      padding: 0;
      margin: 0.6rem 0 0;
    }
    .related-tools-grid li {
      background: #FFFFFF;
      border: 1px solid var(--story-border-soft);
      border-radius: 8px;
      padding: 0.65rem 0.9rem;
      font-size: 0.9rem;
      line-height: 1.48;
    }

    .status-banner {
      background: #FFF7ED;
      border: 1px solid #C2410C;
      color: #9A3412;
      padding: 0.7rem 0.95rem;
      border-radius: 6px;
      margin-bottom: 0.75rem;
      font-size: 0.86rem;
      line-height: 1.45;
    }
    .status-banner a {
      color: #9A3412;
      font-weight: 700;
      text-decoration: underline;
    }
    .status-banner.hidden {
      display: none;
    }

    /* Responsive Tablet, Mobile & 200%-Text-Resize Layout (rem Breakpoints + Effective-rem Classes for WCAG 1.4.4!) */
    body.is-stacked-rem .storybook-spread,
    body.is-stacked-rem .scenario-controls-grid,
    body.is-stacked-rem .studio-budgets-grid,
    body.is-stacked-rem .provenance-legend,
    body.is-stacked-rem .appendix-reconciliation,
    body.is-stacked-rem ul.appendix-summary-list li {
      grid-template-columns: minmax(0, 1fr);
    }
    body.is-stacked-rem .observed-kpi-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    body.is-stacked-rem .footer-grid {
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 12rem), 1fr));
    }

    body.is-compact-rem .storybook-top-bar,
    body.is-compact-rem .storybook-tablist,
    body.is-compact-rem .storybook-footer,
    body.is-compact-rem .storybook-footer-center,
    body.is-compact-rem .storybook-footer-links {
      flex-wrap: wrap;
      white-space: normal;
    }
    body.is-compact-rem .story-h1 {
      font-size: 1.18rem;
    }
    body.is-compact-rem .story-tab-btn {
      flex: 1 1 auto;
      white-space: normal;
    }
    body.is-compact-rem .gap-desktop-svg,
    body.is-compact-rem .role-svg-frame,
    body.is-compact-rem #ca-callouts-overlay,
    body.is-compact-rem .bars-svg-wrap {
      display: none !important;
    }
    body.is-compact-rem .mvisual-card,
    body.is-compact-rem .mobile-ledger-bars {
      display: flex;
    }
    body.is-compact-rem .mmap-callouts {
      display: grid;
    }
    body.is-compact-rem .scenario-controls-grid,
    body.is-compact-rem .studio-budgets-grid,
    body.is-compact-rem .map-canvas-grid,
    body.is-compact-rem .observed-kpi-grid,
    body.is-compact-rem .health-ledger-grid,
    body.is-compact-rem .provenance-legend,
    body.is-compact-rem .appendix-reconciliation,
    body.is-compact-rem ul.appendix-summary-list li,
    body.is-compact-rem dl.faq-dl,
    body.is-compact-rem .related-tools-grid {
      grid-template-columns: minmax(0, 1fr);
    }
    body.is-compact-rem #reference-appendix .section-accordion-body {
      padding: 0.85rem 0.75rem 1.1rem;
    }
    body.is-compact-rem ul.appendix-summary-list li,
    body.is-compact-rem .provenance-item,
    body.is-compact-rem .appendix-reconciliation p {
      padding: 0.75rem;
    }
    body.is-compact-rem ol.endnotes-list,
    body.is-compact-rem dl.faq-dl {
      column-count: 1;
    }
    body.is-compact-rem .stage-layer-label,
    body.is-compact-rem .metric-pill-btn,
    body.is-compact-rem .legend-heading,
    body.is-compact-rem .legend-row,
    body.is-compact-rem .selected-spotlight-box,
    body.is-compact-rem .selected-spotlight-title {
      font-size: 0.82rem;
    }
    body.is-compact-rem .kpi-label,
    body.is-compact-rem .kpi-sub {
      font-size: 0.78rem;
    }
    body.is-compact-rem .top-county-select,
    body.is-compact-rem .county-lookup-bar .control-select {
      max-width: 100%;
      width: 100%;
    }
    body.is-compact-rem .storybook-nav-btn {
      white-space: normal;
      max-width: 100%;
      text-align: center;
    }
    body.is-compact-rem .top-county-picker {
      flex-wrap: wrap;
      width: 100%;
    }
    body.is-compact-rem table.ledger-table thead th:first-child,
    body.is-compact-rem table.ledger-table tbody th[scope="row"] {
      position: static;
      box-shadow: none;
    }
    body.is-compact-rem .nav-links {
      display: none;
      position: absolute;
      top: 100%;
      left: 0;
      right: 0;
      background: #FFFFFF;
      flex-direction: column;
      align-items: flex-start;
      padding: 1rem 1.25rem;
      gap: 0.5rem;
      border-bottom: 1px solid var(--story-border);
    }
    body.is-compact-rem .nav-links.active {
      display: flex;
    }
    body.is-compact-rem .nav-mobile-toggle {
      display: flex;
      min-width: 44px;
      min-height: 44px;
      align-items: center;
      justify-content: center;
    }
    body.is-compact-rem .nav-top-bar .container {
      flex-wrap: wrap;
      gap: 0.25rem 0.75rem;
    }

    @media (max-width: 67.5rem) {
      .storybook-spread,
      .scenario-controls-grid,
      .studio-budgets-grid,
      .provenance-legend,
      .appendix-reconciliation {
        grid-template-columns: minmax(0, 1fr);
      }
      ul.appendix-summary-list li {
        grid-template-columns: minmax(0, 1fr);
        gap: 0.25rem;
      }
      .observed-kpi-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
      .story-breadcrumb a,
      ol.endnotes-list a[href^="#fnref-"],
      .story-tab-btn,
      .storybook-nav-btn,
      .storybook-footer-links a,
      .appendix-lead-cta,
      .metric-pill-btn,
      .btn-clear-county,
      .top-county-select,
      details.tech-details summary,
      details.scenario-drawer > summary {
        min-height: 44px;
        min-width: 44px;
      }
    }

    @media (max-width: 56.25rem) {
      .nav-links {
        display: none;
        position: absolute;
        top: 100%;
        left: 0;
        right: 0;
        background: #FFFFFF;
        flex-direction: column;
        align-items: flex-start;
        padding: 1rem 1.25rem;
        gap: 0.5rem;
        border-bottom: 1px solid var(--story-border);
      }
      .nav-links.active {
        display: flex;
      }
      .nav-mobile-toggle {
        display: flex;
        min-width: 44px;
        min-height: 44px;
        align-items: center;
        justify-content: center;
      }
      .role-context-grid,
      dl.faq-dl,
      .related-tools-grid {
        grid-template-columns: minmax(0, 1fr);
      }
      ol.endnotes-list,
      dl.faq-dl {
        column-count: 1;
      }
      .footer-grid {
        grid-template-columns: repeat(auto-fit, minmax(min(100%, 12rem), 1fr));
      }
    }

    @media (max-width: 48rem) {
      #reference-appendix .section-accordion-body {
        padding: 1.1rem 1rem 1.35rem;
      }
      .story-tab-btn,
      .storybook-nav-btn {
        white-space: normal;
        max-width: 100%;
        text-align: center;
      }
      .gap-desktop-svg,
      .role-svg-frame,
      #ca-callouts-overlay,
      .bars-svg-wrap {
        display: none !important;
      }
      .mvisual-card,
      .mobile-ledger-bars {
        display: flex;
      }
      .mmap-callouts {
        display: grid;
      }
      .scenario-controls-grid,
      .studio-budgets-grid,
      .map-canvas-grid,
      .observed-kpi-grid,
      .health-ledger-grid,
      dl.faq-dl,
      .related-tools-grid {
        grid-template-columns: minmax(0, 1fr);
      }
      ol.endnotes-list,
      dl.faq-dl {
        column-count: 1;
      }
      .map-frame {
        min-height: 260px;
      }
      .map-frame svg {
        max-height: 315px;
      }
      .stage-layer-label,
      .metric-pill-btn,
      .legend-heading,
      .legend-row,
      .selected-spotlight-box,
      .selected-spotlight-title {
        font-size: 0.82rem;
      }
      .kpi-label,
      .kpi-sub {
        font-size: 0.78rem;
      }
      .top-county-select,
      .county-lookup-bar .control-select {
        max-width: 100%;
        width: 100%;
      }
      .top-county-picker {
        flex-wrap: wrap;
        width: 100%;
      }
      table.ledger-table thead th:first-child,
      table.ledger-table tbody th[scope="row"] {
        position: static;
        box-shadow: none;
      }
    }

    @media (max-width: 30rem) {
      .story-h1 {
        font-size: 1.18rem;
      }
      .nav-top-bar .container {
        flex-wrap: wrap;
        gap: 0.25rem 0.75rem;
      }
      .sidecar-container,
      .prose-section .container,
      .container {
        padding-left: 0.75rem;
        padding-right: 0.75rem;
      }
      .storybook-card,
      .county-studio-card {
        padding: 0.85rem;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      html {
        scroll-behavior: auto !important;
      }
      *, *::before, *::after {
        animation-duration: 0.01ms !important;
        animation-iteration-count: 1 !important;
        transition-duration: 0.01ms !important;
        scroll-behavior: auto !important;
      }
    }
  </style>
</head>
<body>
  <a href="#main-content" class="skip-link">Skip to main content</a>

  <!-- Top Bar -->
  <div class="nav-top-bar">
    <div class="container">
      <a href="/contact">Contact</a>
      <a href="/login">Log In</a>
      <a href="/membership" class="nav-top-cta">Join CAPHE</a>
    </div>
  </div>

  <!-- Primary Navigation -->
  <nav class="nav" aria-label="Primary navigation">
    <div class="nav-container">
      <a href="/" class="nav-logo">
        <img src="/assets/images/logo-icon.png" alt="CAPHE">
        <div class="nav-logo-text">CAPHE</div>
      </a>
      <div class="nav-links" id="primary-nav-links">
        <a href="/about" class="nav-link">About</a>
        <div class="nav-dropdown">
          <a href="/programs" class="nav-link">Programs &#9662;</a>
          <div class="nav-dropdown-menu">
            <a href="/programs#peer-review">Peer Review Sessions</a>
            <a href="/programs#working-groups">Working Groups</a>
            <a href="/past-events">Past Events</a>
          </div>
        </div>
        <div class="nav-dropdown">
          <a href="/resources" class="nav-link active">Resources &#9662;</a>
          <div class="nav-dropdown-menu">
            <a href="/case-studies">Case Studies</a>
            <a href="/resources/health-economics-data-sources">Data Sources</a>
            <a href="/tools/access-explorer">Access Explorer</a>
            <a href="/tools/chw-county-story">CHW County Briefing</a>
          </div>
        </div>
      </div>
      <button class="nav-mobile-toggle" aria-label="Toggle menu" aria-controls="primary-nav-links">
        <span></span><span></span><span></span>
      </button>
    </div>
  </nav>

  <main id="main-content" tabindex="-1">
    <!-- Clean Plain-English Masthead -->
    <header class="story-masthead">
      <div class="sidecar-container">
        <nav class="story-breadcrumb" aria-label="Breadcrumb">
          <ol>
            <li><a href="/">Home</a></li>
            <li><a href="/resources">Resources</a></li>
            <li aria-current="page">Community Health Worker County Story</li>
          </ol>
        </nav>
        <h1 class="story-h1">Medi-Cal Per-Visit Reimbursement Cannot Sustain Full-Time Community Health Worker Roles</h1>
        <p class="story-subtitle">Comparing local living-wage costs, unpaid daily care work, and preventable hospital stays across California's 58 counties.</p>
      </div>
    </header>

    <!-- Full-Width (1,360px) Opening Icon-First Role & Medi-Cal Billability Infographic -->
    <section class="role-infographic-section" id="role-infographic-section" aria-labelledby="role-infographic-heading">
      <div class="sidecar-container">
        <div class="role-head">
          <h2 id="role-infographic-heading">One Role Supports Medical Care and Daily Needs. Per-Visit Claims Pay Only for Visits.</h2>
          <p>Community Health Workers (CHWs), <em>Promotores</em>, and Community Health Representatives team up with doctors across clinics, hospitals, counties, and community groups to support care and daily needs.</p>
        </div>

        <div class="role-svg-frame">
          <svg id="role-continuum-svg" viewBox="0 0 1280 316" role="img" aria-labelledby="roleContTitle roleContDesc" xmlns="http://www.w3.org/2000/svg">
            <title id="roleContTitle">Clinical Care and Daily Living Needs Supported by Community Health Workers Versus Medi-Cal Per-Visit Billability</title>
            <desc id="roleContDesc">Six duo-tone icons show clinical care on the left (preventing hospital stays, chronic care, screenings) and daily needs on the right (housing and food, coverage and rides, violence prevention) connected to a central Community Health Worker icon. Below, a navy bar marks 30-minute enrolled visits as Medi-Cal billable while outreach, denied applications, travel, short calls, and notes on both sides are labeled not billable to Medi-Cal.</desc>
            <rect x="0" y="0" width="1280" height="316" rx="10" fill="#FFFFFF"/>

            <rect x="24" y="16" width="448" height="214" rx="16" fill="#F0FDFA"/>
            <rect x="808" y="16" width="448" height="214" rx="16" fill="#EFF6FF"/>

            <text x="248" y="44" text-anchor="middle" fill="#0F766E" font-size="13" font-weight="800" letter-spacing="0.06em">CLINICAL CARE</text>
            <text x="1032" y="44" text-anchor="middle" fill="#0041A5" font-size="13" font-weight="800" letter-spacing="0.06em">DAILY NEEDS</text>

            <path d="M568 120 L472 120" fill="none" stroke="#0F766E" stroke-width="3"/>
            <polygon points="476,114 464,120 476,126" fill="#0F766E"/>
            <path d="M712 120 L808 120" fill="none" stroke="#0041A5" stroke-width="3"/>
            <polygon points="804,114 816,120 804,126" fill="#0041A5"/>

            <!-- Left 1: Hospital Stays -->
            <g transform="translate(98, 120)">
              <circle cx="0" cy="0" r="42" fill="#FFFFFF" stroke="#0F766E" stroke-width="2.2"/>
              <rect x="-22" y="-18" width="26" height="34" rx="3" fill="#CCFBF1" stroke="#0F766E" stroke-width="2"/>
              <line x1="-9" y1="-12" x2="-9" y2="-4" stroke="#115E59" stroke-width="2.4" stroke-linecap="round"/>
              <line x1="-13" y1="-8" x2="-5" y2="-8" stroke="#115E59" stroke-width="2.4" stroke-linecap="round"/>
              <rect x="-17" y="0" width="5" height="5" rx="1" fill="#0F766E"/>
              <rect x="-6" y="0" width="5" height="5" rx="1" fill="#0F766E"/>
              <rect x="-12" y="9" width="6" height="7" fill="#115E59"/>
              <path d="M14 -12 V12 M8 6 L14 13 L20 6" fill="none" stroke="#115E59" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
              <text x="0" y="64" text-anchor="middle" fill="#0F172A" font-size="13.5" font-weight="700">Hospital stays</text>
            </g>

            <!-- Left 2: Chronic Care -->
            <g transform="translate(248, 120)">
              <circle cx="0" cy="0" r="42" fill="#FFFFFF" stroke="#0F766E" stroke-width="2.2"/>
              <path d="M0 18 C-2 16, -22 3, -22 -9 C-22 -17, -15 -22, -8 -22 C-3 -22, 0 -18, 0 -15 C0 -18, 3 -22, 8 -22 C15 -22, 22 -17, 22 -9 C22 3, 2 16, 0 18 Z" fill="#CCFBF1" stroke="#0F766E" stroke-width="2.2" stroke-linejoin="round"/>
              <path d="M-16 -3 H-7 L-3 -11 L3 7 L7 -3 H16" fill="none" stroke="#115E59" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
              <text x="0" y="64" text-anchor="middle" fill="#0F172A" font-size="13.5" font-weight="700">Chronic care</text>
            </g>

            <!-- Left 3: Screenings -->
            <g transform="translate(398, 120)">
              <circle cx="0" cy="0" r="42" fill="#FFFFFF" stroke="#0F766E" stroke-width="2.2"/>
              <rect x="-17" y="-20" width="24" height="32" rx="3" fill="#CCFBF1" stroke="#0F766E" stroke-width="2"/>
              <rect x="-10" y="-23" width="10" height="5" rx="2" fill="#0F766E"/>
              <line x1="-11" y1="-10" x2="1" y2="-10" stroke="#0F766E" stroke-width="2" stroke-linecap="round"/>
              <line x1="-11" y1="-3" x2="-2" y2="-3" stroke="#0F766E" stroke-width="2" stroke-linecap="round"/>
              <circle cx="9" cy="7" r="10" fill="#FFFFFF" stroke="#115E59" stroke-width="2.3"/>
              <path d="M5 7 L8 10 L14 4" fill="none" stroke="#115E59" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>
              <line x1="16" y1="14" x2="21" y2="19" stroke="#115E59" stroke-width="2.6" stroke-linecap="round"/>
              <text x="0" y="64" text-anchor="middle" fill="#0F172A" font-size="13.5" font-weight="700">Screenings</text>
            </g>

            <!-- Center Hub: Community Health Worker -->
            <g transform="translate(640, 116)">
              <circle cx="0" cy="0" r="62" fill="#EFF6FF" stroke="#0041A5" stroke-width="1.8" stroke-dasharray="5,4"/>
              <circle cx="0" cy="0" r="50" fill="#002255"/>
              <circle cx="-13" cy="-8" r="8" fill="#DBEAFE"/>
              <path d="M-27 16 C-27 5, -19 2, -13 2 C-7 2, -1 5, -1 16" fill="#93C5FD"/>
              <circle cx="13" cy="-8" r="8" fill="#CCFBF1"/>
              <path d="M1 16 C1 5, 7 2, 13 2 C19 2, 27 5, 27 16" fill="#5EEAD4"/>
              <path d="M-11 -22 Q0 -31 11 -22" fill="none" stroke="#F9A825" stroke-width="2.6" stroke-linecap="round"/>
              <circle cx="0" cy="-26" r="2.5" fill="#F9A825"/>
              <text x="0" y="86" text-anchor="middle" fill="#002255" font-size="15" font-weight="800">Community Health Worker</text>
            </g>

            <!-- Right 1: Housing & Food -->
            <g transform="translate(882, 120)">
              <circle cx="0" cy="0" r="42" fill="#FFFFFF" stroke="#0041A5" stroke-width="2.2"/>
              <path d="M-21 -2 L0 -20 L21 -2" fill="none" stroke="#0041A5" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
              <path d="M-15 -3 V16 H15 V-3" fill="#DBEAFE" stroke="#0041A5" stroke-width="2.2" stroke-linejoin="round"/>
              <rect x="-4" y="5" width="8" height="11" rx="1.5" fill="#0041A5"/>
              <text x="0" y="64" text-anchor="middle" fill="#0F172A" font-size="13.5" font-weight="700">Housing, food</text>
            </g>

            <!-- Right 2: Coverage & Rides -->
            <g transform="translate(1032, 120)">
              <circle cx="0" cy="0" r="42" fill="#FFFFFF" stroke="#0041A5" stroke-width="2.2"/>
              <rect x="-21" y="-17" width="26" height="19" rx="5" fill="#DBEAFE" stroke="#0041A5" stroke-width="2"/>
              <polygon points="-14,2 -18,8 -9,2" fill="#0041A5"/>
              <line x1="-15" y1="-10" x2="-1" y2="-10" stroke="#0041A5" stroke-width="2" stroke-linecap="round"/>
              <line x1="-15" y1="-5" x2="-5" y2="-5" stroke="#0041A5" stroke-width="2" stroke-linecap="round"/>
              <rect x="-1" y="-4" width="23" height="18" rx="5" fill="#FFFFFF" stroke="#003080" stroke-width="2"/>
              <polygon points="15,14 19,20 10,14" fill="#003080"/>
              <path d="M6 5 L9 8 L16 1" fill="none" stroke="#003080" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
              <text x="0" y="64" text-anchor="middle" fill="#0F172A" font-size="13.5" font-weight="700">Coverage, rides</text>
            </g>

            <!-- Right 3: Violence Prevention -->
            <g transform="translate(1182, 120)">
              <circle cx="0" cy="0" r="42" fill="#FFFFFF" stroke="#0041A5" stroke-width="2.2"/>
              <path d="M0 -21 L18 -13 V-1 C18 11, 9 18, 0 22 C-9 18, -18 11, -18 -1 V-13 Z" fill="#DBEAFE" stroke="#0041A5" stroke-width="2.2" stroke-linejoin="round"/>
              <path d="M0 10 C-1 9, -9 3, -9 -3 C-9 -7, -6 -9, -3 -9 C-1 -9, 0 -7, 0 -6 C0 -7, 1 -9, 3 -9 C6 -9, 9 -7, 9 -3 C9 3, 1 9, 0 10 Z" fill="#0041A5"/>
              <text x="0" y="64" text-anchor="middle" fill="#0F172A" font-size="13" font-weight="700">Violence prevention</text>
            </g>

            <!-- Bottom Standalone CHW Visit-Code (CPT 98960-98962) Billability Span Bars -->
            <line x1="36" y1="278" x2="492" y2="278" stroke="#64748B" stroke-width="2.8" stroke-dasharray="6,6"/>
            <circle cx="36" cy="278" r="4" fill="#64748B"/>
            <text x="264" y="266" text-anchor="middle" fill="#334155" font-size="12.5" font-weight="700">CPT 98960-62 ($0): Outreach, travel</text>

            <rect x="502" y="258" width="276" height="38" rx="19" fill="#003080" stroke="#002255" stroke-width="1.4"/>
            <text x="640" y="282" text-anchor="middle" fill="#FFFFFF" font-size="13" font-weight="800">CPT 98960-62: &ge;16m member visit</text>

            <line x1="788" y1="278" x2="1244" y2="278" stroke="#64748B" stroke-width="2.8" stroke-dasharray="6,6"/>
            <circle cx="1244" cy="278" r="4" fill="#64748B"/>
            <text x="1016" y="266" text-anchor="middle" fill="#334155" font-size="12.5" font-weight="700">CPT 98960-62 ($0): &lt;16m calls, notes</text>
          </svg>
        </div>

        <!-- Responsive rem-Scaled Companion Card for <= 48rem & 200% Text Resize -->
        <div id="mobile-role-card" class="mvisual-card" role="region" aria-label="Clinical and daily needs supported by Community Health Workers versus standalone Medi-Cal visit-code billability">
          <div class="mflow-subcard">
            <div class="mcard-title" style="color:#0F766E;">Clinical Care Support</div>
            <div class="mrule-pills">
              <span class="mrule-pill mrule-yes">Fewer hospital stays</span>
              <span class="mrule-pill mrule-yes">Chronic care coaching</span>
              <span class="mrule-pill mrule-yes">Preventive screenings</span>
            </div>
          </div>
          <div class="mflow-subcard">
            <div class="mcard-title" style="color:#0041A5;">Daily Living Support</div>
            <div class="mrule-pills">
              <span class="mrule-pill mrule-blue">Housing &amp; food</span>
              <span class="mrule-pill mrule-blue">Coverage &amp; transit</span>
              <span class="mrule-pill mrule-blue">Violence prevention</span>
            </div>
          </div>
          <div class="mflow-subcard">
            <div class="mcard-title" style="color:#003080;">Standalone Visit-Code Rules (CPT 98960-98962)</div>
            <div class="mrule-pills">
              <span class="mrule-pill mrule-blue"><span aria-hidden="true">&#10003;</span>CPT 98960-62 (&ge;16m member visit): $26.66 1-on-1; $12.66 or $9.46/person group</span>
              <span class="mrule-pill mrule-no"><span aria-hidden="true">&#10005;</span>CPT 98960-62 pay $0: Outreach, denied forms, travel, &lt;16m calls &amp; notes</span>
            </div>
          </div>
        </div>

        <div class="role-context-grid">
          <div class="role-context-col">
            <strong>Scope of care:</strong> Teams coach patients, guide benefits, run screenings, advocate, and prevent violence. Community outreach means meeting residents at home or in neighborhoods before a scheduled clinic visit.<sup><a href="#endnote-1">[1]</a><a href="#endnote-8">[8]</a></sup>
          </div>
          <div class="role-context-col">
            <strong>Who absorbs unpaid work:</strong> Although 29 of 48 responding state Medicaid programs authorized CHW payment as of July 2022, per-visit claims leave daily non-visit work unfunded.<sup><a href="#endnote-9" id="fnref-9">[9]</a></sup> Without contracts or grants, employers face deficits, groups cut hours, or CHWs go unpaid.<sup><a href="#endnote-2">[2]</a><a href="#endnote-8">[8]</a></sup>
          </div>
        </div>
      </div>
    </section>

    <!-- Visible 60-120 Word Direct Analytical Answer Block -->
    <section class="answer-summary-section" id="analytical-summary" aria-label="Key takeaway">
      <div class="sidecar-container">
        <div class="answer-summary-card">
          <span class="answer-eyebrow">Key Takeaway</span>
          <p class="answer-block">
            Medi-Cal pays one flat $26.66 fee per 30-minute visit ($53.32 per hour) under billing code Current Procedural Terminology (CPT) 98960.<sup><a href="#endnote-1">[1]</a></sup> Billing every hour of a 2,080-hour work year would bring in at most $110,906 before paid leave, travel, or notes.<sup><a href="#endnote-1">[1]</a></sup> Yet our modeled full-time worker cost runs $92,684 to $122,111 per year across 58 counties ($103,719 statewide).<sup><a href="#endnote-2">[2]</a></sup> Matching that cost takes 1,738 to 2,290 visit hours per year before unpaid outreach or denied forms.<sup><a href="#endnote-8">[8]</a></sup> Modeled yearly visit claims bring in $2,853 to $39,110.<sup><a href="#endnote-1">[1]</a><a href="#endnote-3">[3]</a></sup> Full-time teams pair visit fees with health plan contracts, hospital funds, or public health grants.<sup><a href="#endnote-3">[3]</a><a href="#endnote-8">[8]</a></sup>
          </p>
        </div>
      </div>
    </section>

    <!-- Screen Reader Live Announcer -->
    <div id="sr-step-announcer" class="visually-hidden" aria-live="polite" aria-atomic="true"></div>

    <!-- Horizontal 5-Tab Storybook Section -->
    <section class="storybook-section" id="storybook-section" aria-label="Five-part 58-county Community Health Worker reimbursement story">
      <div class="sidecar-container">
        <h2 class="visually-hidden">Five-Part County Reimbursement Storybook</h2>
        <div id="data-status-banner" class="status-banner hidden" role="alert"></div>

        <div class="provenance-strip" role="note" aria-label="Provenance key">
          <span><span class="prov-badge prov-observed"><span aria-hidden="true">&#9679;</span> Observed Data</span> Public records</span>
          <span><span class="prov-badge prov-assumed"><span aria-hidden="true">&#9670;</span> Assumed Input</span> Scenario settings</span>
          <span><span class="prov-badge prov-modeled"><span aria-hidden="true">&#9650;</span> Modeled Estimate</span> Simulated outputs</span>
        </div>

        <!-- Unified Top Storybook Bar: 5 Single-Line WAI-ARIA Tabs -->
        <div class="storybook-top-bar">
          <div class="storybook-tablist" role="tablist" aria-label="Storybook chapters">
            <button type="button" role="tab" id="story-tab-1" class="story-tab-btn is-active" aria-selected="true" aria-controls="story-panel-1" tabindex="0" data-tab="1">1. Visit Pay Gap</button>
            <button type="button" role="tab" id="story-tab-2" class="story-tab-btn" aria-selected="false" aria-controls="story-panel-2" tabindex="-1" data-tab="2">2. Program Limits</button>
            <button type="button" role="tab" id="story-tab-3" class="story-tab-btn" aria-selected="false" aria-controls="story-panel-3" tabindex="-1" data-tab="3">3. Need vs. Cost</button>
            <button type="button" role="tab" id="story-tab-4" class="story-tab-btn" aria-selected="false" aria-controls="story-panel-4" tabindex="-1" data-tab="4">4. Unshared Savings</button>
            <button type="button" role="tab" id="story-tab-5" class="story-tab-btn" aria-selected="false" aria-controls="story-panel-5" tabindex="-1" data-tab="5">5. 2-Year Outreach</button>
          </div>
        </div>

        <div class="storybook-card" id="visual-stage">
          <div class="stage-chrome-top">
            <div class="stage-chrome-left">
              <span class="stage-step-pill" id="stageStepPill">Page 1 of 5</span>
              <span class="prov-badge prov-modeled" id="stageProvBadge"><span aria-hidden="true">&#9679;</span> Observed + <span aria-hidden="true">&#9650;</span> Modeled</span>
              <h2 class="stage-title visually-hidden" id="stageTitle">1-on-1 Visit Hours Needed at $26.66 vs. 2,080 Paid Work Hours</h2>
            </div>

            <div class="top-county-picker">
              <label for="topCountySelect">County:</label>
              <select id="topCountySelect" class="top-county-select">
                <option value="STATEWIDE">California Statewide</option>
              </select>
            </div>
          </div>

          <div id="stage-status-banner" class="status-banner hidden" role="alert"></div>

          <!-- PAGE 1: MODELED VISIT-HOUR MATH & UNBILLED WORK -->
          <div class="storybook-panel is-active" role="tabpanel" id="story-panel-1" aria-labelledby="story-tab-1">
            <div class="storybook-spread">
              <article class="story-step" id="step-1" data-step="1" aria-labelledby="step-1-title">
                <h3 id="step-1-title">Flat $26.66 visit rates leave few paid hours for unbilled work.</h3>
                <p>Modeled role cost (pay, health plan, and staff support) runs $92,684 to $122,111 across counties.<sup><a href="#endnote-2" id="fnref-2">[2]</a></sup> Medi-Cal pays $26.66 per 30-minute visit.<sup><a href="#endnote-1" id="fnref-1">[1]</a></sup> Matching that cost takes 1,738 to 2,290 visit hours in a 2,080-hour year, plus unpaid travel and denied forms.<sup><a href="#endnote-8">[8]</a></sup></p>
                <p class="visual-cue"><strong>On the chart:</strong> Lower-wage roles leave 342 paid hours for leave, calls, notes, forms, and travel. Statewide leaves 135. SF and San Mateo leave none.</p>
              </article>

              <div class="spread-visual" id="scene-gap">
                <svg id="scene-gap-svg" class="scene-svg gap-desktop-svg" viewBox="0 0 760 440" role="img" aria-labelledby="gapSceneTitle gapSceneDesc" xmlns="http://www.w3.org/2000/svg">
                  <title id="gapSceneTitle">1-on-1 Medi-Cal Visit Hours Needed at $26.66 per 30-Minute Visit vs. 2,080 Paid Full-Time Hours</title>
                  <desc id="gapSceneDesc">Three separate solid horizontal bars on a 0 to 2,400 hours per year scale showing modeled 1-on-1 visit hours needed at the observed $26.66 per 30-minute visit rate ($53.32 per hour) to match modeled full-time living-wage role cost: 1,738 hours ($92,684) in 36 lower-wage counties and 1,945 hours ($103,719) statewide below the line, with only the San Francisco and San Mateo bar (2,290 hours, $122,111) crossing past the 2,080 paid work hours per year dashed line, alongside four categories of work paid $0 under standalone Medi-Cal visit codes including denied Medi-Cal applications.</desc>
                  <rect x="0" y="0" width="760" height="440" rx="10" fill="#F8FAFC"/>

                  <text id="gapFocusLabel" x="28" y="34" fill="#0F172A" font-size="14.5" font-weight="800">Visit Hours Needed ($26.66/30m)</text>

                  <!-- Shared 0..2,400 hrs/yr Scale (x=212..692, width=480px = 0.20px/hr; 2,080 paid hrs/yr = x=628) -->
                  <line x1="212" y1="68" x2="212" y2="236" stroke="#64748B" stroke-width="1.4"/>

                  <!-- Row 1: 36 Lower-Wage Counties ($92,684 -> 1,738 visit hrs/yr) -->
                  <text x="28" y="100" fill="#0F172A" font-size="13.5" font-weight="700">Lower-wage (36)</text>
                  <rect id="gapBarRural" x="212" y="78" width="348" height="34" rx="5" fill="#475569"/>
                  <text id="gapRuralVal" x="226" y="100" fill="#FFFFFF" font-size="13" font-weight="800">${fmtInt(RURAL_VISIT_HRS)} hrs ($92,684)</text>

                  <!-- Row 2: Selected County / Statewide ($103,719 -> 1,945 visit hrs/yr) -->
                  <text id="gapMidRowLabel" x="28" y="156" fill="#0F172A" font-size="13.5" font-weight="800">Statewide</text>
                  <rect id="gapBarSelected" x="212" y="134" width="389" height="34" rx="5" fill="#003080"/>
                  <text id="gapSelectedVal" x="226" y="156" fill="#FFFFFF" font-size="13" font-weight="800">${fmtInt(STATE_VISIT_HRS)} hrs ($103,719)</text>

                  <!-- Row 3: San Francisco & San Mateo ($122,111 -> 2,290 visit hrs/yr > 2,080 paid hrs!) -->
                  <text x="28" y="212" fill="#0F172A" font-size="13.5" font-weight="700">SF, San Mateo</text>
                  <rect id="gapBarHigh" x="212" y="190" width="458" height="34" rx="5" fill="#9A3412"/>
                  <text id="gapHighVal" x="226" y="212" fill="#FFFFFF" font-size="13" font-weight="800">${fmtInt(HIGH_VISIT_HRS)} hrs ($122,111)</text>
                  <text id="gapOverTxt" x="678" y="212" fill="#9A3412" font-size="12" font-weight="800">+210 hrs</text>

                  <!-- 2,080 Paid Full-Time Hours Reference Line (Drawn over bars with white halo for crisp contrast) -->
                  <line x1="628" y1="64" x2="628" y2="238" stroke="#FFFFFF" stroke-width="4.2" aria-hidden="true"/>
                  <line id="gapBreakevenLine" x1="628" y1="64" x2="628" y2="238" stroke="#0F172A" stroke-width="2.2" stroke-dasharray="5,3"/>
                  <text id="gapBreakevenTxt" x="628" y="54" text-anchor="middle" fill="#0F172A" font-size="12" font-weight="800">2,080 paid hrs</text>

                  <line x1="28" y1="254" x2="732" y2="254" stroke="#94A3B8" stroke-width="1.2" stroke-dasharray="4,4" aria-hidden="true"/>

                  <!-- Bottom Panel: Tasks Paid $0 by Standalone Medi-Cal CHW Visit Codes (CPT 98960-98962) -->
                  <text x="28" y="282" fill="#0F172A" font-size="14" font-weight="800">Visit Codes ($0)</text>

                  <g transform="translate(28, 298)">
                    <!-- Card 1: Short Check-Ins (<16m), Texts & Third-Party Calls -->
                    <rect x="0" y="0" width="164" height="112" rx="10" fill="#FFFFFF" stroke="#CBD5E1" stroke-width="1.2"/>
                    <circle cx="82" cy="40" r="20" fill="#F1F5F9" stroke="#475569" stroke-width="1.5"/>
                    <path d="M75 33 C75 43, 81 49, 91 49 L94 45 L89 42 L87 44 C83 43, 80 40, 79 36 L81 34 L78 29 Z" fill="#334155"/>
                    <text x="82" y="88" text-anchor="middle" fill="#0F172A" font-size="13" font-weight="800">Short calls/texts</text>

                    <!-- Card 2: Charting, Supervision & Missed Slots -->
                    <g transform="translate(180, 0)">
                      <rect x="0" y="0" width="164" height="112" rx="10" fill="#FFFFFF" stroke="#CBD5E1" stroke-width="1.2"/>
                      <circle cx="82" cy="40" r="20" fill="#F1F5F9" stroke="#475569" stroke-width="1.5"/>
                      <rect x="73" y="29" width="18" height="22" rx="2.5" fill="#FFFFFF" stroke="#334155" stroke-width="1.8"/>
                      <line x1="77" y1="36" x2="87" y2="36" stroke="#334155" stroke-width="1.8"/>
                      <line x1="77" y1="42" x2="85" y2="42" stroke="#334155" stroke-width="1.8"/>
                      <text x="82" y="88" text-anchor="middle" fill="#0F172A" font-size="13" font-weight="800">Notes, no-shows</text>
                    </g>

                    <!-- Card 3: Helping Applicants Who Turn Out Ineligible / Denied Applications -->
                    <g transform="translate(360, 0)">
                      <rect x="0" y="0" width="164" height="112" rx="10" fill="#FFFFFF" stroke="#CBD5E1" stroke-width="1.2"/>
                      <circle cx="82" cy="40" r="20" fill="#F1F5F9" stroke="#475569" stroke-width="1.5"/>
                      <rect x="72" y="28" width="16" height="21" rx="2.5" fill="#FFFFFF" stroke="#334155" stroke-width="1.7"/>
                      <line x1="75.5" y1="34" x2="84.5" y2="34" stroke="#334155" stroke-width="1.6"/>
                      <line x1="75.5" y1="39" x2="82.5" y2="39" stroke="#334155" stroke-width="1.6"/>
                      <circle cx="90" cy="47" r="6.5" fill="#9A3412"/>
                      <line x1="87.5" y1="44.5" x2="92.5" y2="49.5" stroke="#FFFFFF" stroke-width="1.8" stroke-linecap="round"/>
                      <line x1="92.5" y1="44.5" x2="87.5" y2="49.5" stroke="#FFFFFF" stroke-width="1.8" stroke-linecap="round"/>
                      <text x="82" y="88" text-anchor="middle" fill="#0F172A" font-size="12.5" font-weight="800">Denied applications</text>
                    </g>

                    <!-- Card 4: Home & Community Travel -->
                    <g transform="translate(540, 0)">
                      <rect x="0" y="0" width="164" height="112" rx="10" fill="#FFFFFF" stroke="#CBD5E1" stroke-width="1.2"/>
                      <circle cx="82" cy="40" r="20" fill="#F1F5F9" stroke="#475569" stroke-width="1.5"/>
                      <path d="M70 46 Q82 30 94 46" fill="none" stroke="#334155" stroke-width="2.2" stroke-dasharray="3,2"/>
                      <circle cx="72" cy="46" r="3" fill="#334155"/>
                      <circle cx="92" cy="46" r="3" fill="#334155"/>
                      <text x="82" y="88" text-anchor="middle" fill="#0F172A" font-size="13" font-weight="800">Home travel</text>
                    </g>
                  </g>
                </svg>

                <!-- Native rem-Scaled HTML/CSS Visual Card for Mobile, Tablet & 200% Text-Resize Reflow (<= 48rem) -->
                <div id="mobile-gap-card" class="mvisual-card" role="region" aria-label="1-on-1 Medi-Cal visit hours needed at $26.66 per 30-minute visit versus 2,080 paid work hours">
                  <div class="mcard-head">
                    <span id="mobGapFocusLabel" class="mcard-title">Visit Hours ($26.66/30m)</span>
                    <span class="mcard-pill-navy">2,080 paid hrs/yr</span>
                  </div>

                  <div class="mbar-group">
                    <div class="mbar-label-row"><span>Lower-wage (36)</span><span class="mbar-val">${fmtInt(RURAL_VISIT_HRS)} hrs ($92,684)</span></div>
                    <div class="mgap-solid-track"><div class="mgap-solid-fill" style="width:72.4%; background:#475569;"></div></div>
                  </div>
                  <div class="mbar-group">
                    <div class="mbar-label-row"><span id="mobGapMidLabel">California Statewide</span><span id="mobGapMidVal" class="mbar-val">${fmtInt(STATE_VISIT_HRS)} hrs ($103,719)</span></div>
                    <div class="mgap-solid-track"><div id="mobGapMidBar" class="mgap-solid-fill" style="width:81.0%; background:#003080;"></div></div>
                  </div>
                  <div class="mbar-group">
                    <div class="mbar-label-row"><span>SF &amp; San Mateo</span><span class="mbar-val" style="color:#9A3412;">${fmtInt(HIGH_VISIT_HRS)} hrs ($122,111 &middot; +210h over 2,080h)</span></div>
                    <div class="mgap-solid-track"><div class="mgap-solid-fill" style="width:95.4%; background:#9A3412;"></div></div>
                  </div>

                  <div class="mcard-divider" aria-hidden="true"></div>
                  <div class="munbilled-heading">Visit Codes Pay $0</div>
                  <div class="munbilled-grid">
                    <div class="munbilled-item">
                      <svg class="munbilled-icon" viewBox="0 0 28 28" aria-hidden="true"><circle cx="14" cy="14" r="13" fill="#F1F5F9" stroke="#475569" stroke-width="1.5"/><path d="M9.5 10 C9.5 16, 13 19.5, 18.5 19.5 L20.5 17 L17.5 15 L16.2 16.2 C14 15.5, 12.5 14, 11.8 11.8 L13 10.5 L11 7.5 Z" fill="#334155"/></svg>
                      <span>Short calls/texts</span>
                    </div>
                    <div class="munbilled-item">
                      <svg class="munbilled-icon" viewBox="0 0 28 28" aria-hidden="true"><circle cx="14" cy="14" r="13" fill="#F1F5F9" stroke="#475569" stroke-width="1.5"/><rect x="8.5" y="7" width="11" height="14" rx="2" fill="#FFFFFF" stroke="#334155" stroke-width="1.6"/><line x1="11" y1="11.5" x2="17" y2="11.5" stroke="#334155" stroke-width="1.6"/><line x1="11" y1="15.5" x2="15.5" y2="15.5" stroke="#334155" stroke-width="1.6"/></svg>
                      <span>Notes, no-shows</span>
                    </div>
                    <div class="munbilled-item">
                      <svg class="munbilled-icon" viewBox="0 0 28 28" aria-hidden="true"><circle cx="14" cy="14" r="13" fill="#F1F5F9" stroke="#475569" stroke-width="1.5"/><rect x="8" y="6.5" width="10" height="13" rx="1.8" fill="#FFFFFF" stroke="#334155" stroke-width="1.5"/><circle cx="19" cy="18.5" r="4.5" fill="#9A3412"/><line x1="17.3" y1="16.8" x2="20.7" y2="20.2" stroke="#FFFFFF" stroke-width="1.5"/><line x1="20.7" y1="16.8" x2="17.3" y2="20.2" stroke="#FFFFFF" stroke-width="1.5"/></svg>
                      <span>Application help if denied</span>
                    </div>
                    <div class="munbilled-item">
                      <svg class="munbilled-icon" viewBox="0 0 28 28" aria-hidden="true"><circle cx="14" cy="14" r="13" fill="#F1F5F9" stroke="#475569" stroke-width="1.5"/><path d="M7 17.5 Q14 8 21 17.5" fill="none" stroke="#334155" stroke-width="2" stroke-dasharray="3,2"/><circle cx="8" cy="17.5" r="2.2" fill="#334155"/><circle cx="20" cy="17.5" r="2.2" fill="#334155"/></svg>
                      <span>Home travel</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- PAGE 2: MEDI-CAL PAYMENT RULES SCOREBOARD -->
          <div class="storybook-panel" role="tabpanel" id="story-panel-2" aria-labelledby="story-tab-2" hidden>
            <div class="storybook-spread">
              <article class="story-step" id="step-2" data-step="2" aria-labelledby="step-2-title">
                <h3 id="step-2-title">Other Medi-Cal rules pay for outreach only in strict cases.</h3>
                <p>Standard CHW codes pay only for member visits of at least 16 minutes, so teams test other Medi-Cal rules.<sup><a href="#endnote-8" id="fnref-8">[8]</a></sup> Yet strict rules limit each program. High-need care plans, county-only claims, and flat clinic rates all leave general roles out.<sup><a href="#endnote-8">[8]</a></sup></p>
                <p class="visual-cue"><strong>On the chart:</strong> Read across each row to see why no program funds general roles.</p>
              </article>

              <div class="spread-visual" id="scene-rules">
                <svg id="scene-rules-svg" class="scene-svg gap-desktop-svg" viewBox="0 0 760 388" role="img" aria-labelledby="rulesTitle rulesDesc" xmlns="http://www.w3.org/2000/svg">
                  <title id="rulesTitle">Medi-Cal Payment Rules Matrix: Standalone CHW Claims vs. Gated Medi-Cal Programs</title>
                  <desc id="rulesDesc">Four-row hairline comparison matrix showing Standalone CHW visit codes getting $0 for unenrolled outreach and denied applications, G-codes-only coverage for indirect coordination after a clinician Evaluation and Management (E/M) visit, and no local wage scale, while sister Medi-Cal programs cover outreach or local costs only behind strict eligibility rules: CalAIM Enhanced Care Management (ECM) is restricted to high-need Populations of Focus with plan-negotiated rates; County Medi-Cal Administrative Activities (CMAA) and Targeted Case Management (TCM) apply only to county agencies putting up local Certified Public Expenditure (CPE) match; and Federally Qualified Health Center (FQHC) Prospective Payment System (PPS) yields $0 marginal visit revenue for adding a CHW while Behavioral Health Peer county schedules exclude CHW services.</desc>
                  <rect x="0" y="0" width="760" height="388" rx="10" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1"/>

                  <text x="28" y="38" fill="#0F172A" font-size="13" font-weight="800">Program</text>
                  <text x="316" y="38" fill="#0F172A" font-size="13" font-weight="800">Outreach</text>
                  <text x="468" y="38" fill="#0F172A" font-size="13" font-weight="800">Indirect</text>
                  <text x="616" y="38" fill="#0F172A" font-size="13" font-weight="800">Local Pay</text>
                  <line x1="20" y1="52" x2="740" y2="52" stroke="#0F172A" stroke-width="1.6"/>

                  <g transform="translate(0, 56)">
                    <rect x="20" y="2" width="720" height="76" rx="6" fill="#FFF7ED"/>
                    <text x="28" y="32" fill="#9A3412" font-size="14" font-weight="800">Standalone CHW</text>
                    <text x="28" y="54" fill="#9A3412" font-size="12.5" font-weight="600">Visit codes</text>

                    <g aria-hidden="true" stroke="#9A3412" stroke-width="2.4" stroke-linecap="round"><line x1="318" y1="34" x2="328" y2="44"/><line x1="328" y1="34" x2="318" y2="44"/></g>
                    <text x="338" y="44" fill="#9A3412" font-size="13.5" font-weight="800">$0</text>

                    <g aria-hidden="true"><line x1="472" y1="31" x2="472" y2="41" stroke="#475569" stroke-width="2.4" stroke-linecap="round"/><circle cx="472" cy="46" r="1.7" fill="#475569"/></g>
                    <text x="484" y="44" fill="#334155" font-size="13" font-weight="700">G-codes only</text>

                    <g aria-hidden="true" stroke="#9A3412" stroke-width="2.4" stroke-linecap="round"><line x1="618" y1="34" x2="628" y2="44"/><line x1="628" y1="34" x2="618" y2="44"/></g>
                    <text x="638" y="44" fill="#9A3412" font-size="13" font-weight="800">No local</text>
                  </g>
                  <line x1="20" y1="138" x2="740" y2="138" stroke="#CBD5E1" stroke-width="1"/>

                  <g transform="translate(0, 140)">
                    <text x="28" y="32" fill="#0F172A" font-size="14" font-weight="800">CalAIM ECM</text>
                    <text x="28" y="54" fill="#475569" font-size="12.5" font-weight="600">High-need only</text>

                    <g aria-hidden="true"><line x1="322" y1="31" x2="322" y2="41" stroke="#475569" stroke-width="2.4" stroke-linecap="round"/><circle cx="322" cy="46" r="1.7" fill="#475569"/></g>
                    <text x="334" y="44" fill="#334155" font-size="13" font-weight="700">High-need</text>

                    <path d="M468 39 L473 44 L482 32" fill="none" stroke="#0F766E" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"/>
                    <text x="490" y="44" fill="#115E59" font-size="13" font-weight="800">Monthly</text>

                    <g aria-hidden="true"><line x1="620" y1="31" x2="620" y2="41" stroke="#475569" stroke-width="2.4" stroke-linecap="round"/><circle cx="620" cy="46" r="1.7" fill="#475569"/></g>
                    <text x="632" y="44" fill="#334155" font-size="13" font-weight="700">Plan-set</text>
                  </g>
                  <line x1="20" y1="220" x2="740" y2="220" stroke="#CBD5E1" stroke-width="1"/>

                  <g transform="translate(0, 222)">
                    <text x="28" y="32" fill="#0F172A" font-size="14" font-weight="800">County CMAA/TCM</text>
                    <text x="28" y="54" fill="#475569" font-size="12.5" font-weight="600">Counties only</text>

                    <g aria-hidden="true"><line x1="322" y1="31" x2="322" y2="41" stroke="#475569" stroke-width="2.4" stroke-linecap="round"/><circle cx="322" cy="46" r="1.7" fill="#475569"/></g>
                    <text x="334" y="44" fill="#334155" font-size="13" font-weight="700">Survey</text>

                    <g aria-hidden="true"><line x1="472" y1="31" x2="472" y2="41" stroke="#475569" stroke-width="2.4" stroke-linecap="round"/><circle cx="472" cy="46" r="1.7" fill="#475569"/></g>
                    <text x="484" y="44" fill="#334155" font-size="13" font-weight="700">TCM</text>

                    <path d="M616 39 L621 44 L630 32" fill="none" stroke="#0F766E" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"/>
                    <text x="638" y="44" fill="#115E59" font-size="13" font-weight="800">County</text>
                  </g>
                  <line x1="20" y1="302" x2="740" y2="302" stroke="#CBD5E1" stroke-width="1"/>

                  <g transform="translate(0, 304)">
                    <text x="28" y="32" fill="#0F172A" font-size="14" font-weight="800">Clinic PPS/Peers</text>
                    <text x="28" y="54" fill="#475569" font-size="12.5" font-weight="600">Restricted</text>

                    <g aria-hidden="true"><line x1="322" y1="31" x2="322" y2="41" stroke="#475569" stroke-width="2.4" stroke-linecap="round"/><circle cx="322" cy="46" r="1.7" fill="#475569"/></g>
                    <text x="334" y="44" fill="#334155" font-size="13" font-weight="700">Peers</text>

                    <g aria-hidden="true" stroke="#9A3412" stroke-width="2.4" stroke-linecap="round"><line x1="468" y1="34" x2="478" y2="44"/><line x1="478" y1="34" x2="468" y2="44"/></g>
                    <text x="488" y="44" fill="#9A3412" font-size="13" font-weight="800">$0 new</text>

                    <g aria-hidden="true"><line x1="620" y1="31" x2="620" y2="41" stroke="#475569" stroke-width="2.4" stroke-linecap="round"/><circle cx="620" cy="46" r="1.7" fill="#475569"/></g>
                    <text x="632" y="44" fill="#334155" font-size="13" font-weight="700">Peers</text>
                  </g>
                </svg>

                <div id="mobile-rules-card" class="mvisual-card" role="region" aria-label="Medi-Cal payment rules comparison across programs">
                  <div class="mflow-subcard mflow-subcard-alert">
                    <div class="mcard-title" style="color:#9A3412;">Standalone CHW</div>
                    <div class="mrule-pills">
                      <span class="mrule-pill mrule-no"><span aria-hidden="true">&#10005;</span>Outreach/denied: $0</span>
                      <span class="mrule-pill mrule-warn"><span aria-hidden="true">!</span>Indirect: G-codes only</span>
                      <span class="mrule-pill mrule-no"><span aria-hidden="true">&#10005;</span>No local pay</span>
                    </div>
                  </div>
                  <div class="mflow-subcard">
                    <div class="mcard-title">CalAIM ECM (Members with complex needs only)</div>
                    <div class="mrule-pills">
                      <span class="mrule-pill mrule-warn"><span aria-hidden="true">!</span>Outreach: High-need only</span>
                      <span class="mrule-pill mrule-yes"><span aria-hidden="true">&#10003;</span>Indirect: Monthly rate</span>
                      <span class="mrule-pill mrule-warn"><span aria-hidden="true">!</span>Pay: Plan-negotiated</span>
                    </div>
                  </div>
                  <div class="mflow-subcard">
                    <div class="mcard-title">County CMAA/TCM (Counties only)</div>
                    <div class="mrule-pills">
                      <span class="mrule-pill mrule-warn"><span aria-hidden="true">!</span>Outreach: Survey %</span>
                      <span class="mrule-pill mrule-warn"><span aria-hidden="true">!</span>Indirect: TCM</span>
                      <span class="mrule-pill mrule-yes"><span aria-hidden="true">&#10003;</span>Pay: County CPE cost</span>
                    </div>
                  </div>
                  <div class="mflow-subcard">
                    <div class="mcard-title">Clinic PPS/Peers (Restricted)</div>
                    <div class="mrule-pills">
                      <span class="mrule-pill mrule-warn"><span aria-hidden="true">!</span>Outreach: Behavioral peers only</span>
                      <span class="mrule-pill mrule-no"><span aria-hidden="true">&#10005;</span>FQHC PPS: $0 new CHW visit</span>
                      <span class="mrule-pill mrule-warn"><span aria-hidden="true">!</span>County tiers: Peers only</span>
                    </div>
                  </div>
                </div>
                <p class="rules-acronym-note"><strong>Key.</strong> CalAIM: California Advancing and Innovating Medi-Cal. G-codes: Healthcare Common Procedure Coding System (HCPCS). ECM: Enhanced Care Management. CMAA: County Medi-Cal Administrative Activities. TCM: Targeted Case Management. CPE: Certified Public Expenditure. FQHC: Federally Qualified Health Center. PPS: Prospective Payment System.</p>
              </div>
            </div>
          </div>

          <!-- PAGE 3: UNIFIED 58-COUNTY INTERACTIVE MAP -->
          <div class="storybook-panel" role="tabpanel" id="story-panel-3" aria-labelledby="story-tab-3" hidden>
            <div class="storybook-spread">
              <article class="story-step" id="step-3" data-step="3" aria-labelledby="step-3-title">
                <h3 id="step-3-title">Hospital stays peak inland, while role costs peak on the coast.</h3>
                <p>Inland counties log top stay rates. Butte logs 1,580 stays per 100,000 adults.<sup><a href="#endnote-2">[2]</a></sup> Tulare logs the top adult Medi-Cal ratio at 48%.<sup><a href="#endnote-5" id="fnref-5">[5]</a><a href="#endnote-6" id="fnref-6">[6]</a></sup> Yet modeled role cost rises from $92,684 inland to $122,111 on the coast at one flat rate.<sup><a href="#endnote-1">[1]</a><a href="#endnote-2">[2]</a></sup></p>
                <p class="visual-cue"><strong>On the map:</strong> Switch map metrics or select any county to compare stays, Medi-Cal share, and role cost.</p>
              </article>

              <div class="spread-visual" id="scene-map">
                <div class="map-scene-toolbar" role="group" aria-label="Select map metric">
                  <span class="stage-layer-label">Observed:</span>
                  <button type="button" class="metric-pill-btn is-active" data-layer="pqi" aria-pressed="true">Preventable Stays</button>
                  <button type="button" class="metric-pill-btn" data-layer="mcal" aria-pressed="false">Adult Medi-Cal %</button>
                  <span class="stage-layer-label" style="margin-left:0.3rem;">Modeled:</span>
                  <button type="button" class="metric-pill-btn" data-layer="cost" aria-pressed="false">Role Cost</button>
                  <button type="button" class="metric-pill-btn" data-layer="netcash" aria-pressed="false">Plan Offset</button>
                  <button type="button" class="metric-pill-btn" data-layer="icer" aria-pressed="false">2-Yr Health</button>
                  <button type="button" class="btn-clear-county hidden" id="btnResetStatewide" aria-label="All CA: reset map to California Statewide">All CA</button>
                </div>

                <a href="#btnStoryPrev" class="map-skip-link" id="mapSkipLink">Skip 58 map county paths</a>

                <div id="mobile-map-callouts" class="mmap-callouts" aria-label="Highlighted county comparisons">
                  <div class="mmap-chip"><strong id="mobMapCallTitle1">Butte: 1,580 / 100K</strong><span id="mobMapCallSub1">Highest stay rate</span></div>
                  <div class="mmap-chip"><strong id="mobMapCallTitle2">San Mateo: 569 / 100K</strong><span id="mobMapCallSub2">Low coastal rate</span></div>
                </div>

                <div class="map-canvas-grid">
                  <div class="map-frame" id="map-frame">
                    <svg id="ca-map-svg" focusable="false" tabindex="-1" role="group" aria-labelledby="caMapTitle caMapDesc" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 947" width="800" height="947" stroke-linecap="round" stroke-linejoin="round">
                      <title id="caMapTitle">California 58-County Community Health Worker Map</title>
                      <desc id="caMapDesc">Interactive choropleth map of all 58 California counties. Tab to a county and press Enter or Space, or choose a county in the top menu, to inspect local benchmarks.</desc>
                      <g id="ca-counties">
${countyPaths.join('\n')}
                      </g>
                      <g id="ca-highlights-overlay" aria-hidden="true" pointer-events="none"></g>
                      <g id="ca-callouts-overlay" aria-hidden="true" pointer-events="none">
                        <line id="mapCallLine1" x1="213" y1="233" x2="412" y2="152" stroke="#0F172A" stroke-width="2.2"/>
                        <circle id="mapCallDot1" cx="213" cy="233" r="6.5" fill="#F9A825" stroke="#0F172A" stroke-width="2"/>
                        <rect x="412" y="114" width="368" height="72" rx="10" fill="#FFFFFF" stroke="#CBD5E1" stroke-width="1.8"/>
                        <text id="mapCallTitle1" x="428" y="145" fill="#0F172A" font-size="24" font-weight="800">Butte: 1,580 / 100K</text>
                        <text id="mapCallSub1" x="428" y="173" fill="#334155" font-size="20" font-weight="600">Highest stay rate</text>

                        <line id="mapCallLine2" x1="145" y1="445" x2="128" y2="670" stroke="#0F172A" stroke-width="2.2"/>
                        <circle id="mapCallDot2" cx="145" cy="445" r="6.5" fill="#F9A825" stroke="#0F172A" stroke-width="2"/>
                        <rect x="12" y="670" width="356" height="72" rx="10" fill="#FFFFFF" stroke="#CBD5E1" stroke-width="1.8"/>
                        <text id="mapCallTitle2" x="28" y="701" fill="#0F172A" font-size="24" font-weight="800">San Mateo: 569 / 100K</text>
                        <text id="mapCallSub2" x="28" y="729" fill="#334155" font-size="20" font-weight="600">Low coastal rate</text>
                      </g>
                    </svg>
                    <div id="map-tooltip" class="map-tooltip hidden" aria-hidden="true"></div>
                  </div>

                  <div class="map-side-rail">
                    <div class="map-legend-box" id="map-legend-box" role="region" aria-label="Map color legend">
                      <div class="legend-heading" id="legendHeading">Preventable Stays / 100K</div>
                      <div class="legend-items" id="legendItems">
                        <div class="legend-row"><span class="legend-swatch-wrap"><span class="legend-swatch" style="background:#E2E8F0;"></span>Suppressed (&lt;11 stays)</span><span class="legend-count">2</span></div>
                        <div class="legend-row"><span class="legend-swatch-wrap"><span class="legend-swatch" style="background:#FDE68A;"></span>298 to 749 / 100K</span><span class="legend-count">17</span></div>
                        <div class="legend-row"><span class="legend-swatch-wrap"><span class="legend-swatch" style="background:#F59E0B;"></span>750 to 999 / 100K</span><span class="legend-count">18</span></div>
                        <div class="legend-row"><span class="legend-swatch-wrap"><span class="legend-swatch" style="background:#D97706;"></span>1,000 to 1,199</span><span class="legend-count">11</span></div>
                        <div class="legend-row"><span class="legend-swatch-wrap"><span class="legend-swatch" style="background:#9A3412;"></span>1,200 to 1,579.6</span><span class="legend-count">10</span></div>
                      </div>
                    </div>

                    <div class="selected-spotlight-box" id="selectedSpotlightBox">
                      <span class="selected-spotlight-title" id="mapRailCountyTitle">California Statewide</span>
                      <div id="selectedSpotlightBody">
                        <strong>Modeled cost:</strong> $103,719/yr (${fmtInt(STATE_VISIT_HRS)} visit hrs)<br>
                        <strong>Medi-Cal:</strong> 28.2% (2026/2024 pop; 8,744,615)<br>
                        <strong>Stays:</strong> 902.5 / 100K (279,905)<br>
                        <strong>Modeled Plan Net:</strong> +$3,287<br>
                        <strong>Modeled 2-Yr:</strong> $14,870 / Quality-Adjusted Life Year (QALY)
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- PAGE 4: ROLE COST VS. PLAN & HOSPITAL STAY SAVINGS -->
          <div class="storybook-panel" role="tabpanel" id="story-panel-4" aria-labelledby="story-tab-4" hidden>
            <div class="storybook-spread">
              <article class="story-step" id="step-4" data-step="4" aria-labelledby="step-4-title">
                <h3 id="step-4-title">Plans and risk hospitals keep stay savings, while visit fees leave a gap.</h3>
                <p>For 55 patients home from the hospital, modeled rates project $107,006 in plan savings or $291,171 in bed savings.<sup><a href="#endnote-3" id="fnref-3">[3]</a></sup> Yet 1-on-1 visits pay at most $8,531. Health plans and risk hospitals keep stay savings without a contract, so roles lose funds.</p>
                <p class="visual-cue"><strong>On the chart:</strong> Compare the unfunded role gap on the left with stay savings on the right.</p>
              </article>

              <div class="spread-visual" id="scene-incidence">
                <svg id="scene-incidence-svg" class="scene-svg gap-desktop-svg" viewBox="0 0 760 420" role="img" aria-labelledby="incTitle incDesc" xmlns="http://www.w3.org/2000/svg">
                  <title id="incTitle">Separate Budgets: Full-Time Living-Wage Role Cost vs. Health Plan and Hospital Stay Savings</title>
                  <desc id="incDesc">Two-column comparison for a modeled post-hospital home follow-up cohort showing modeled full-time living-wage role cost versus up to $8,531 in 1-on-1 visit claims on the left (leaving $95,188 unfunded statewide), contrasted with $107,006 in health plan claim savings and $291,171 in hospital bed savings on the right, where a plan or hospital contract can share savings.</desc>
                  <rect x="0" y="0" width="760" height="420" rx="10" fill="#F8FAFC"/>

                  <g transform="translate(24, 26)">
                    <rect x="0" y="0" width="272" height="368" rx="12" fill="#FFFFFF" stroke="#CBD5E1" stroke-width="1.6"/>
                    <text x="22" y="36" fill="#0F172A" font-size="15" font-weight="800">1. Full-Time Role Cost</text>

                    <text id="incWorkerCostTxt" x="22" y="84" fill="#0F172A" font-size="14" font-weight="700">Full-time role: $103,719</text>
                    <rect x="22" y="96" width="228" height="34" rx="6" fill="#F1F5F9"/>
                    <rect id="incWorkerBar" x="22" y="96" width="79" height="34" rx="6" fill="#334155"/>

                    <text id="incVisitFeeTxt" x="22" y="176" fill="#9A3412" font-size="14" font-weight="700">Visit claims: $8,531 max</text>
                    <rect x="22" y="188" width="228" height="34" rx="6" fill="#F1F5F9"/>
                    <rect x="22" y="188" width="7" height="34" rx="4" fill="#B45309"/>

                    <rect x="22" y="256" width="228" height="86" rx="10" fill="#FFF7ED" stroke="#FDBA74" stroke-width="1.2"/>
                    <text id="incAgencyGapBig" x="36" y="306" fill="#9A3412" font-size="17" font-weight="800">Unfunded: $95,188</text>
                  </g>

                  <g transform="translate(304, 146)">
                    <path d="M144 34 C98 0, 54 0, 8 34" fill="none" stroke="#0041A5" stroke-width="3.5"/>
                    <polygon points="12,25 3,37 18,37" fill="#0041A5"/>
                    <rect x="4" y="48" width="144" height="68" rx="10" fill="#EFF6FF" stroke="#0041A5" stroke-width="1.4"/>
                    <text x="76" y="76" text-anchor="middle" fill="#003080" font-size="12.5" font-weight="800">Plan or Hospital</text>
                    <text x="76" y="98" text-anchor="middle" fill="#0F172A" font-size="12" font-weight="600">Can share savings</text>
                  </g>

                  <g transform="translate(464, 26)">
                    <rect x="0" y="0" width="272" height="368" rx="12" fill="#FFFFFF" stroke="#CBD5E1" stroke-width="1.6"/>
                    <text x="22" y="36" fill="#115E59" font-size="15" font-weight="800">2. Modeled Stay Savings</text>

                    <text x="22" y="84" fill="#0F172A" font-size="14" font-weight="700">Plan savings: +$107,006</text>
                    <rect x="22" y="96" width="228" height="34" rx="6" fill="#F1F5F9"/>
                    <rect x="22" y="96" width="81" height="34" rx="6" fill="#0F766E"/>

                    <text x="22" y="176" fill="#0F172A" font-size="14" font-weight="700">Bed savings: +$291,171</text>
                    <rect x="22" y="188" width="228" height="34" rx="6" fill="#F1F5F9"/>
                    <rect x="22" y="188" width="221" height="34" rx="6" fill="#0F766E"/>

                    <rect id="incPlanNetBox" x="22" y="256" width="228" height="86" rx="10" fill="#F0FDFA" stroke="#5EEAD4" stroke-width="1.2"/>
                    <text id="incPlanNetTxt" x="36" y="306" fill="#115E59" font-size="16" font-weight="800">Plan net: +$3,287</text>
                  </g>
                </svg>

                <div id="mobile-incidence-card" class="mvisual-card" role="region" aria-label="Separate budgets: full-time living-wage role cost versus health plan and hospital stay savings">
                  <div class="mflow-subcard">
                    <div class="mcard-title" style="color:#0F172A;">1. Full-Time Role Cost</div>
                    <div class="mbar-group">
                      <div class="mbar-label-row"><span id="mobIncWorkerTxt">Full-time role: $103,719</span></div>
                      <div class="mflow-track"><div id="mobIncWorkerBar" class="mflow-fill" style="width:34.6%; background:#334155;"></div></div>
                    </div>
                    <div class="mbar-group">
                      <div class="mbar-label-row" style="color:#9A3412;"><span>Visit claims: $8,531 max</span></div>
                      <div class="mflow-track"><div class="mflow-fill" style="width:2.8%; background:#B45309;"></div></div>
                    </div>
                    <div id="mobIncGapTxt" class="mcard-shortfall">Unfunded: $95,188</div>
                  </div>

                  <div class="mflow-bridge">Contract Can Share Savings</div>

                  <div class="mflow-subcard">
                    <div class="mcard-title" style="color:#115E59;">2. Modeled Stay Savings</div>
                    <div class="mbar-group">
                      <div class="mbar-label-row"><span>Plan savings: +$107,006</span></div>
                      <div class="mflow-track"><div class="mflow-fill" style="width:35.7%; background:#0F766E;"></div></div>
                    </div>
                    <div class="mbar-group">
                      <div class="mbar-label-row"><span>Bed savings: +$291,171</span></div>
                      <div class="mflow-track"><div class="mflow-fill" style="width:97.1%; background:#0F766E;"></div></div>
                    </div>
                    <div id="mobIncPlanNetTxt" class="mcard-plannet">Plan net: +$3,287</div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- PAGE 5: SEPARATE TIME HORIZONS FOR NEIGHBORHOOD OUTREACH -->
          <div class="storybook-panel" role="tabpanel" id="story-panel-5" aria-labelledby="story-tab-5" hidden>
            <div class="storybook-spread">
              <article class="story-step" id="step-5" data-step="5" aria-labelledby="step-5-title">
                <h3 id="step-5-title">Year 1 outreach cash stays separate from two-year health costs.</h3>
                <p>With 150 neighbors in 10 ZIP codes, Year 1 bed and broad cost offsets ($34,900) cover about a third of ongoing outreach role cost ($98,469). Two-year net cost is $14,870 per assumed healthy year (+8.18 years).<sup><a href="#endnote-4" id="fnref-4">[4]</a><a href="#endnote-7" id="fnref-7">[7]</a></sup> Both budgets stay separate.</p>
                <p class="visual-cue"><strong>On the chart:</strong> Compare Year 1 cost and offsets on top with the two-year range below.</p>
              </article>

              <div class="spread-visual" id="scene-horizons">
                <svg id="scene-horizons-svg" class="scene-svg gap-desktop-svg" viewBox="0 0 760 356" role="img" aria-labelledby="horTitle horDesc" xmlns="http://www.w3.org/2000/svg">
                  <title id="horTitle">Separate Budgets: Outreach Year-1 Cash vs. Matched Two-Year Health Costs</title>
                  <desc id="horDesc">Two-row comparison for neighborhood Promotora outreach (150 adults across 10 ZIP codes) keeping Year-1 hospital bed and societal cost offsets ($10,000 to $63,300 across 56 non-suppressed counties; $34,900 statewide) in Budget A separated from matched two-year discounted ongoing cost per illustrative healthy year ($5,645 in Butte to $22,190 in San Mateo) in Budget B.</desc>
                  <rect x="0" y="0" width="760" height="356" rx="10" fill="#F8FAFC"/>

                  <g transform="translate(24, 16)">
                    <rect x="0" y="0" width="712" height="136" rx="10" fill="#FFFFFF" stroke="#CBD5E1" stroke-width="1.2"/>
                    <text x="24" y="30" fill="#0F172A" font-size="14.5" font-weight="800">Modeled Outreach Year 1</text>
                    <text id="horCountyBadge" x="688" y="30" text-anchor="end" fill="#475569" font-size="13" font-weight="700">Statewide</text>

                    <text id="horYr1CostTxt" x="24" y="70" fill="#0F172A" font-size="14" font-weight="700">Ongoing cost: $98,469</text>
                    <rect id="horYr1CostRect" x="256" y="52" width="246" height="24" rx="4" fill="#475569"/>

                    <text id="horYr1OffTxt" x="24" y="112" fill="#115E59" font-size="13.5" font-weight="700">Bed &amp; societal offset: $34,900</text>
                    <rect id="horYr1OffRect" x="256" y="94" width="87" height="24" rx="4" fill="#0F766E"/>
                  </g>

                  <g transform="translate(24, 164)">
                    <text x="0" y="12" fill="#475569" font-size="12" font-weight="700">Separate budget below</text>
                    <line x1="152" y1="8" x2="712" y2="8" stroke="#64748B" stroke-width="1" stroke-dasharray="4,4"/>
                  </g>

                  <g transform="translate(24, 188)">
                    <rect x="0" y="0" width="712" height="152" rx="10" fill="#FFFFFF" stroke="#CBD5E1" stroke-width="1.2"/>
                    <text x="24" y="32" fill="#115E59" font-size="14.5" font-weight="800">Assumed 2-Yr Health</text>

                    <text id="hor2YrIcerBig" x="24" y="84" fill="#115E59" font-size="24" font-weight="800">$14,870 / healthy year</text>
                    <text id="hor2YrQalySub" x="24" y="114" fill="#334155" font-size="13.5" font-weight="700">+8.18 assumed healthy years</text>

                    <g transform="translate(376, 44)">
                      <rect x="0" y="42" width="300" height="14" rx="7" fill="#E2E8F0"/>
                      <rect x="67.7" y="42" width="198.6" height="14" rx="7" fill="#0F766E"/>

                      <text x="67.7" y="80" text-anchor="middle" fill="#115E59" font-size="12" font-weight="700">Butte $5,645</text>
                      <text x="296" y="80" text-anchor="end" fill="#003080" font-size="12" font-weight="700">San Mateo $22,190</text>

                      <g id="horGaugePin" transform="translate(178.4, 0)">
                        <polygon points="0,38 -7,25 7,25" fill="#B45309" stroke="#0F172A" stroke-width="1.2"/>
                        <circle cx="0" cy="49" r="5.5" fill="#B45309" stroke="#0F172A" stroke-width="1.6"/>
                        <text id="horGaugePinTxt" x="0" y="18" text-anchor="middle" fill="#9A3412" font-size="12" font-weight="800">Statewide</text>
                      </g>
                    </g>
                  </g>
                </svg>

                <div id="mobile-horizons-card" class="mvisual-card" role="region" aria-label="Separate budgets: Year-1 outreach cash versus matched two-year health costs">
                  <div class="mflow-subcard">
                    <div class="mcard-head">
                      <span class="mcard-title" style="color:#003080;">Modeled Outreach Year 1</span>
                      <span id="mobHorCountyBadge" class="mcard-pill-navy">California Statewide</span>
                    </div>
                    <div class="mbar-group">
                      <div class="mbar-label-row"><span id="mobHorCostTxt">Ongoing cost: $98,469</span></div>
                      <div class="mflow-track"><div id="mobHorCostRect" class="mflow-fill" style="width:82.1%; background:#475569;"></div></div>
                    </div>
                    <div class="mbar-group">
                      <div class="mbar-label-row" style="color:#115E59;"><span id="mobHorOffTxt">Bed &amp; societal offset: $34,900</span></div>
                      <div class="mflow-track"><div id="mobHorOffRect" class="mflow-fill" style="width:29.1%; background:#0F766E;"></div></div>
                    </div>
                  </div>

                  <div class="mcard-divider-navy">Separate budget below</div>

                  <div class="mflow-subcard">
                    <div class="mcard-title" style="color:#115E59;">Assumed 2-Yr Health</div>
                    <div id="mobHorIcerBig" class="mcard-icer-big">$14,870 / healthy year</div>
                    <div class="mbar-label-row">
                      <span id="mobHorQalySub">+8.18 assumed healthy years</span>
                      <span style="color:#003080;">Butte $5,645 to San Mateo $22,190</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- Storybook Page-Turner Footer -->
          <div class="storybook-footer">
            <button type="button" class="storybook-nav-btn" id="btnStoryPrev" disabled>&larr; Previous</button>
            <div class="storybook-footer-center">
              <span class="storybook-page-indicator" id="storyPageIndicator">Page 1 of 5 &middot; Visit Pay Gap</span>
              <span class="storybook-footer-links">
                <a href="#archetype-table-section">8-County Table &darr;</a>
                <a href="#reference-appendix">Methods &darr;</a>
              </span>
            </div>
            <button type="button" class="storybook-nav-btn storybook-nav-next" id="btnStoryNext">Next: Program Limits &rarr;</button>
          </div>
        </div>
      </div>
    </section>

    <!-- Static Archetype Reference Table (First Accordion Below Storybook, Matching Footer Link Order) -->
    <section class="prose-section" id="archetype-table-section" aria-labelledby="archetype-heading">
      <div class="container">
        <h2 id="archetype-heading">Compare 8 Sample Counties Side by Side</h2>
        <p class="section-lead">
          Public-record baselines and modeled scenario values from 2024 HCAI Prevention Quality Indicator (PQI) 90, 2024 BLS QCEW, 2026 DHCS, and 2020 U.S. Census files across California Statewide and eight county archetypes (Column 6 holds $107,006 IMPaCT-informed modeled plan savings constant across counties so differences reflect wages only, and excludes visit-fee transfers so payer outflows are never double-counted).
        </p>

        <div class="table-scroll-region" role="region" aria-label="County archetype comparison table" tabindex="0">
          <table class="ledger-table" id="archetype-ledger-table">
            <caption>Observed County Baselines, Modeled Loaded Role Costs, Modeled Year-1 Post-Hospital Plan Offset Balances, and Modeled Two-Year Ongoing Outreach Cost per Illustrative QALY</caption>
            <thead>
              <tr>
                <th scope="col">Jurisdiction</th>
                <th scope="col" class="num">Loaded CHW Cost<br><span style="font-weight:400;font-size:0.75rem;">(Modeled; BLS-Scaled)</span></th>
                <th scope="col" class="num">1-on-1 Visit Hrs (30m Visits)<br><span style="font-weight:400;font-size:0.75rem;">(Modeled Cost / $53.32 hr; $26.66 per 30m)</span></th>
                <th scope="col" class="num">Adult Medi-Cal % (Adults)<br><span style="font-weight:400;font-size:0.75rem;">(2026 DHCS / 2024 18+ Pop)</span></th>
                <th scope="col" class="num">PQI 90 Stays / 100K (Stays)<br><span style="font-weight:400;font-size:0.75rem;">(Observed 2024 HCAI)</span></th>
                <th scope="col" class="num">Modeled Plan Offset Balance<br><span style="font-weight:400;font-size:0.75rem;">($107,006 IMPaCT-informed modeled plan savings minus cost; wage-driven, excl. fees)</span></th>
                <th scope="col" class="num">Modeled 2-Yr $/Illus. QALY<br><span style="font-weight:400;font-size:0.75rem;">(2-yr ongoing net / +8.18 illus. QALYs)</span></th>
              </tr>
            </thead>
            <tbody>
${archetypeRowsHtml}
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <!-- BELOW-THE-STORY FULL-WIDTH REFERENCE APPENDIX -->
    <section class="prose-section alt-bg" id="reference-appendix" aria-labelledby="appendix-heading">
      <div class="container">
        <h2 id="appendix-heading">What We Know vs. What We Model (and Do Not Know)</h2>
        <div class="appendix-lead-group">
          <p class="section-lead">
            In CAPHE's county compensation model, employing one Full-Time Equivalent (FTE) CHW has a <strong>modeled loaded role cost of $92,684 to $122,111</strong> per year ($103,719 statewide). Base salaries scale an assumed $54,000 statewide salary using observed 2024 U.S. Bureau of Labor Statistics (BLS QCEW) county weekly wages ($932 to $3,789 per week; $1,772 statewide). County base pay runs from a $48,000 minimum across 36 lower-wage counties (including Riverside, San Bernardino, Fresno, and Kern) up to $59,000 in Santa Clara and $64,000 in San Francisco and San Mateo. Each county's direct subtotal adds 35% fringe benefits ($18,900 statewide), salary-scaled supervision ($17,390 statewide), and $4,000 fixed training and equipment ($94,290 statewide). Adding 10% shared overhead on that direct subtotal yields $9,429 statewide ($103,719 total) and $111,010 + $11,101 = $122,111 at the $64,000 cap.<sup><a href="#endnote-2">[2]</a></sup>
          </p>
          <p>
            Medi-Cal pays supervising providers an observed flat <strong>$26.66 per 30-minute individual unit (CPT 98960)</strong> statewide.<sup><a href="#endnote-1">[1]</a></sup> Group sessions pay <strong>$12.66 per member for 2 to 4 members (CPT 98961)</strong> and <strong>$9.46 per member for 5 to 8 members (CPT 98962)</strong> per 30-minute unit.<sup><a href="#endnote-1">[1]</a></sup> Matching a full-time role through individual $26.66 visits requires a modeled <strong>3,477 to 4,580 uninterrupted 30-minute visits</strong>, or <strong>1,738 to 2,290 visit hours</strong> inside a 2,080-hour paid work year. Those break-even hours leave little or no paid time for leave, charting, supervision, missed appointments, travel, uninsured outreach, or denied Medi-Cal applications.<sup><a href="#endnote-8">[8]</a></sup>
          </p>
          <p>
            Because California has no statewide time-use log of non-billable CHW hours, optional scenarios compare illustrative caseloads across three care settings. Modeled CPT 98960 claims reach $39,110 across 1,467 scheduled primary-care clinic visits (with higher claims only in patient-months meeting &ge; 31-minute G0019 and same-month G0022 rules). Post-hospital home follow-up yields $5,679 to $8,531 across 213 to 320 visits, and neighborhood Promotora outreach yields $2,853 to $5,332 across 107 to 200 visits. Hospital and clinic cohorts offset <strong>~$107,000 to $291,000</strong> in modeled Year-1 plan claims or hospital bed costs on Budget A, calibrated to a -30% hospitalization point estimate from one randomized IMPaCT trial (p = 0.17, not powered for utilization).<sup><a href="#endnote-3">[3]</a></sup>
          </p>
          <p>
            Across the 56 counties with unsuppressed HCAI PQI 92 records, two-year ongoing neighborhood outreach ($98,469 per year after onboarding) yields an illustrative <strong>+8.18 QALYs</strong> on Budget B without combining cash claims with QALYs. Net cost runs <strong>~$5,600 to $22,200 per illustrative QALY</strong> using hospital bed and societal offsets ($34,900 statewide; ~$20,554 per QALY statewide using the $10,600 direct Medi-Cal medical offset).<sup><a href="#endnote-4">[4]</a><a href="#endnote-7">[7]</a></sup>
          </p>
          <p>
            <a href="/case-studies/chw-health-outcomes" class="appendix-lead-cta">Read the full 4-model case study &rarr;</a>
          </p>
        </div>

        <h3 class="appendix-subheading">Observed Records, Assumed Inputs, and Modeled Estimates</h3>
        <div class="provenance-legend" role="note" aria-label="Known data versus assumed and modeled inputs">
          <div class="provenance-item">
            <span class="prov-item-head"><span class="prov-badge prov-observed"><span aria-hidden="true">&#9679;</span> Observed Data</span> <strong>Known from Public Records</strong></span>
            <span class="prov-item-body">DHCS State Plan $26.66 individual (CPT 98960) and $12.66 / $9.46 per-member group (CPT 98961 to 98962) Medi-Cal fee rates (SPA 22-0001). Observed 2024 BLS QCEW county all-industry weekly wages ($932 to $3,789 per week; $1,772 statewide = 100.0 wage index). Also includes 2026 DHCS Medi-Cal enrollment (8,744,615 adults; 13,267,227 total), 2020 U.S. Census population (39,383,745 residents), and 279,905 statewide preventable hospital stays (2024 HCAI PQI 90; small counts &lt;11 suppressed in Alpine and Sierra).</span>
          </div>
          <div class="provenance-item">
            <span class="prov-item-head"><span class="prov-badge prov-assumed"><span aria-hidden="true">&#9670;</span> Assumed Input</span> <strong>Salary, Loading &amp; Scenario Assumptions</strong></span>
            <span class="prov-item-body">Base CHW pay assumes $54,000 statewide, adjusted across counties using a 0.65 + 0.35 weight on local BLS weekly wages with a $48,000 minimum in 36 lower-wage counties and Bay Area caps ($59,000 in Santa Clara; $64,000 in San Francisco and San Mateo). Role loading adds 35% fringe benefits, salary-scaled supervision ($17,390 statewide), $4,000 fixed training and equipment, and 10% shared overhead on the direct subtotal (-$2,350 ongoing clinic; -$5,250 ongoing Promotora outreach). Optional scenarios test 55, 75, and 150-person caseloads, 50% to 125% IMPaCT-informed scenario sensitivity, and 0.0545 illustrative 2-year QALYs per adult.</span>
          </div>
          <div class="provenance-item">
            <span class="prov-item-head"><span class="prov-badge prov-modeled"><span aria-hidden="true">&#9650;</span> Modeled Estimate</span> <strong>Modeled Role Costs, Returns &amp; Unpriced Value</strong></span>
            <span class="prov-item-body">County full-time loaded CHW role costs ($92,684 to $122,111, not directly observed BLS payrolls), break-even 1-on-1 visit hours (1,738 to 2,290 hours/yr at $26.66), and annual visit claims are modeled estimates. Year-1 plan claim or hospital bed offsets are calibrated to a -30% hospitalization point estimate from one randomized IMPaCT trial (0.45 vs. 0.64 admissions per patient-year, p = 0.17, not powered for utilization) alongside CAPHE IMPaCT-informed Emergency Department (ED) and 30-day return-stay parameters. Matched two-year cost per illustrative QALY is withheld for suppressed Alpine and Sierra; community trust and startup infrastructure are unpriced.</span>
          </div>
        </div>
      </div>
    </section>

    <!-- Medi-Cal State Plan & Program Payment Rules Comparison Section -->
    <section class="prose-section" id="medi-cal-rules-section" aria-labelledby="medi-cal-rules-heading">
      <div class="container">
        <h2 id="medi-cal-rules-heading">Why Other Medi-Cal Programs Reimburse Community Outreach and Local Costs Only Under Strict Eligibility Rules</h2>
        <p class="section-lead">
          Other Medi-Cal programs cover community outreach (finding and connecting residents to care before a scheduled clinic visit) or local wage costs only behind strict patient, employer, and local-match restrictions.<sup><a href="#endnote-1">[1]</a><a href="#endnote-8">[8]</a></sup>
        </p>

        <div class="table-scroll-region" role="region" aria-label="Medi-Cal program payment comparison table" tabindex="0">
          <table class="ledger-table" id="medi-cal-rules-table">
            <caption>Medi-Cal State Plan and Waiver Reimbursement Rules and Eligibility Restrictions Across Standalone CHW Claims and Three Sister Programs</caption>
            <thead>
              <tr>
                <th scope="col">Medi-Cal Program</th>
                <th scope="col">Community Outreach &amp; Denied Forms</th>
                <th scope="col">Indirect Care, Short Calls &amp; Notes</th>
                <th scope="col">County Wage &amp; Overhead Scale</th>
                <th scope="col">Eligibility Gate &amp; Legal Authority</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">Standalone CHW Benefit<br><span style="font-weight:400;font-size:0.78rem;">(SPA 22-0001 &amp; SPA 25-0016)</span></th>
                <td><strong style="color:#9A3412;">Not billable ($0).</strong> Unenrolled community outreach (reaching uninsured residents), transport, and Medi-Cal application help when eligibility is denied pay $0 (member renewals and CalFresh/CalWORKs navigation are billable; Provider Manual pp. 4 to 5, 21).</td>
                <td><strong style="color:#1E293B;">G-codes only.</strong> CPT 98960 covers direct &ge; 16-min member sessions ($0 for &lt; 16-min calls, texts, or non-present coordination); Healthcare Common Procedure Coding System (HCPCS) G0019 (CMS 60-min monthly base code; up to 1 unit/day per DHCS Billing FAQ Q7) + G0022 (up to 4 units/mo; 2 hr) cover cumulative coordination only after a CMS-defined initiating E/M visit (Evaluation and Management; 6-mo DHCS window).</td>
                <td><strong style="color:#9A3412;">No county wage scale.</strong> Flat $26.66 1-on-1 / $12.66 or $9.46 per-member group (SPA 22-0001) or lowest CA Medicare locality (SPA 25-0016, priced claim by claim until DHCS posts a schedule); CHW visits do not count as standalone FQHC PPS visits.</td>
                <td>42 CFR 440.130(c); DHCS chose CPT 98960 to 98962 (&le; 80% Medicare) and G0019/G0022 (100% lowest Medicare; CMS owns initiating-visit rule).</td>
              </tr>
              <tr>
                <th scope="row">CalAIM Enhanced Care Management<br><span style="font-weight:400;font-size:0.78rem;">(High-Need Managed Care Only)</span></th>
                <td><strong style="color:#1E293B;">Members with complex needs only.</strong> Core Service #1 pre-enrollment outreach billed via G9008 and G9012 (modifier U8), restricted to ECM Populations of Focus.</td>
                <td><strong style="color:#115E59;">Monthly PMPM (ECM panels).</strong> Monthly Per-Member-Per-Month (PMPM) rate covers care navigation plus non-present team conferencing (G9007) for enrolled ECM members.</td>
                <td><strong style="color:#1E293B;">Plan-negotiated (not wage-indexed).</strong> Managed Care Plans negotiate PMPM rates (plus Providing Access and Transforming Health, or PATH, startup grants) that vary by plan and often require supplemental grants.</td>
                <td>1915(b) CalAIM benefit; strictly gated to DHCS high-acuity Populations of Focus (unavailable for general preventive panels).</td>
              </tr>
              <tr>
                <th scope="row">County Admin &amp; Case Management<br><span style="font-weight:400;font-size:0.78rem;">(CMAA &amp; TCM: Counties Only)</span></th>
                <td><strong style="color:#1E293B;">County survey share only.</strong> CMAA reimburses the Medi-Cal time-survey fraction of county outreach and Medi-Cal application assistance regardless of individual approval.</td>
                <td><strong style="color:#1E293B;">County TCM only.</strong> Covers assessment, care plans, referrals, and monitoring follow-up for eligible TCM target groups.</td>
                <td><strong style="color:#115E59;">Actual county cost (requires local match).</strong> Certified Public Expenditure (CPE) settlement reflects county salaries and overhead when the county puts up local public funds.</td>
                <td>Restricted to Local Governmental Agencies (LGAs) providing local CPE match; private clinics and independent CBOs cannot claim directly (CBO = Community-Based Organization).</td>
              </tr>
              <tr>
                <th scope="row">Clinic PPS &amp; Behavioral Peers<br><span style="font-weight:400;font-size:0.78rem;">(FQHC PPS &amp; County BHPR)</span></th>
                <td><strong style="color:#1E293B;">Behavioral peers only.</strong> General clinic canvassing is non-PPS; outreach billing applies only inside county specialty behavioral health peer programs.</td>
                <td><strong style="color:#9A3412;">$0 marginal FQHC visit.</strong> FQHC PPS bundles overhead into licensed clinician visits, so hiring a CHW adds $0 new PPS revenue without a formal Scope-of-Service rate change.</td>
                <td><strong style="color:#1E293B;">Specialty behavioral peers only.</strong> Behavioral Health Payment Reform (BHPR) county rate tiers apply only to certified Behavioral Health Peer Support Specialists.</td>
                <td>42 U.S.C. Section 1396a(bb) clinic PPS and CalAIM BHPR county schedules (CHW Provider Manual p. 21 explicitly excludes Peer Support Services).</td>
              </tr>
            </tbody>
          </table>
        </div>

        <details class="tech-details" style="margin-top: 0.9rem;">
          <summary>Legal &amp; rulemaking authority: which limits come from federal statutes, CMS code definitions, or California DHCS choices</summary>
          <div class="tech-details-body">
            <ol class="policy-layers-list">
              <li><strong>Federal Medicaid &amp; Clinic Statutes:</strong> Federal encounter rules bar clinical claims for unenrolled individuals (meaning helping an uninsured applicant who turns out ineligible pays $0 under clinical CHW codes), and federal and state clinic statutes (42 U.S.C. Section 1396d(l)(2); Welfare and Institutions Code Section 14132.100(g)) restrict standalone FQHC Prospective Payment System (PPS) visits to licensed clinicians, yielding $0 marginal PPS revenue when a standard FQHC hires a CHW without a formal scope-of-service rate change.</li>
              <li><strong>CMS National HCPCS Code Definitions:</strong> When DHCS adopted Healthcare Common Procedure Coding System (HCPCS) G0019 (CMS 60-minute monthly base code requiring &ge; 31 documented minutes, claimable up to one 60-minute unit daily per DHCS Billing FAQ Q7; mutually exclusive in the same month with CPT 98960) and same-month add-on G0022 (up to four 30-minute units, or two hours, monthly, billed only alongside G0019) under SPA 25-0016 (effective April 1, 2025), the initiating Evaluation and Management (E/M) visit and Social Determinants of Health (SDOH) treatment plan requirement was built into CMS's national HCPCS code definition and cannot be removed without CMS approval (while DHCS set the 6-month lookback window).</li>
              <li><strong>DHCS Code &amp; Rate-Setting Choices:</strong> Because 42 CFR Section 440.130(c) did not mandate specific codes or flat statewide pricing, DHCS chose CPT 98960 to 98962 at &le; 80% of Medicare ($26.66 individual and $12.66 or $9.46 per-member group flat statewide, requiring &ge; 16 uninterrupted minutes with the member) and pegged SPA 25-0016 to 100% of California's lowest Medicare locality without county wage scaling (allowing higher clinic claims above the $39,110 CPT 98960 baseline in eligible patient-months that meet E/M, SDOH care-plan, and &ge; 31-minute G0019 base-unit requirements before any same-month G0022 add-on units, while adding $0 to standing-order outreach).</li>
            </ol>
          </div>
        </details>
      </div>
    </section>

    <!-- Full-Width Two-Column FAQ Section -->
    <section class="prose-section alt-bg" id="faq" aria-labelledby="faq-heading">
      <div class="container">
        <h2 id="faq-heading">Frequently Asked Questions</h2>
        <p class="section-lead">How flat Medi-Cal visit fees, unpaid care work, local wages, and hospital stays link up.</p>
        <dl class="faq-dl">
${faqDlHtml}
        </dl>
      </div>
    </section>

    <!-- Full-Width Two-Column Sources, Endnotes & Related CAPHE Tools -->
    <section class="prose-section" id="sources-endnotes" aria-labelledby="sources-heading">
      <div class="container">
        <h2 id="sources-heading">Data Provenance, Endnotes, and Related Tools</h2>
        <p class="section-lead">All empirical benchmarks trace to open federal and State of California administrative releases.</p>

        <ol class="endnotes-list">
          <li id="endnote-1">
            <a href="https://www.dhcs.ca.gov/services/medi-cal/Pages/CHW-Benefit.aspx" target="_blank" rel="noopener noreferrer">California Department of Health Care Services (DHCS) State Plan Amendment (SPA) 22-0001 &amp; Medi-Cal / Children and Youth Behavioral Health Initiative (CYBHI) CHW Fee Schedule<span class="visually-hidden"> (opens in a new tab)</span></a>. Establishes flat statewide supervising-provider rates (with modifier U2) of $26.66 per 30-minute individual unit (CPT 98960), $12.66 per member per 30 minutes for 2 to 4 members (CPT 98961), and $9.46 per member per 30 minutes for 5 to 8 members (CPT 98962), with zero county wage adjustment. <a href="#fnref-1" aria-label="Back to reference 1">&uarr;</a>
          </li>
          <li id="endnote-2">
            <a href="https://www.bls.gov/cew/" target="_blank" rel="noopener noreferrer">U.S. Bureau of Labor Statistics (BLS) Quarterly Census of Employment and Wages (QCEW, 2024)<span class="visually-hidden"> (opens in a new tab)</span></a>, <a href="https://data.chhs.ca.gov/dataset/rates-of-preventable-hospitalizations-for-selected-medical-conditions-by-county" target="_blank" rel="noopener noreferrer">California Department of Health Care Access and Information (HCAI) Prevention Quality Indicators (PQI, 2024)<span class="visually-hidden"> (opens in a new tab)</span></a>, and <a href="https://healthforce.ucsf.edu/publications" target="_blank" rel="noopener noreferrer">University of California, San Francisco (UCSF) Healthforce Center California CHW Workforce Surveys<span class="visually-hidden"> (opens in a new tab)</span></a>. BLS QCEW supplies observed 58-county weekly wages ($932 to $3,789/week all-industry; $1,772/week statewide) used to scale CAPHE's modeled CHW base salaries ($48,000 minimum across 36 lower-wage counties, $54,000 statewide, $59,000 Santa Clara, and $64,000 San Francisco/San Mateo) and modeled full-time loaded role costs ($92,684 to $122,111, summing base salary, 35% benefits, salary-scaled supervision at round($19,000 &times; base / $59,000) or $17,390 statewide, and $4,000 fixed training and equipment, plus 10% shared overhead on the direct subtotal); UCSF Healthforce surveys supply CHW supervision and stipend/workforce context; and HCAI PQI supplies 279,905 observed preventable adult hospital stays across 31,012,717 California adults (58-county sum = 279,899, with 6 PQI 90 stays and 4 PQI 92 stays suppressed across Alpine and Sierra under HCAI &lt;11 small-cell rules; Sierra logs 2 unsuppressed PQI 91 stays). <a href="#fnref-2" aria-label="Back to reference 2">&uarr;</a>
          </li>
          <li id="endnote-3">
            <a href="https://doi.org/10.1377/hlthaff.2019.00981" target="_blank" rel="noopener noreferrer">Kangovi, Mitra, Grande, Long &amp; Asch (2020), Health Affairs, 39(2), 207 to 213<span class="visually-hidden"> (opens in a new tab)</span></a> and <a href="https://hcai.ca.gov/data/healthcare-utilization/" target="_blank" rel="noopener noreferrer">HCAI / Agency for Healthcare Research and Quality (AHRQ) Healthcare Cost and Utilization Project (HCUP) Hospital Cost Files<span class="visually-hidden"> (opens in a new tab)</span></a>. One randomized IMPaCT CHW trial (Kangovi et al. 2020) found 0.45 vs. 0.64 inpatient admissions per patient-year, a 30% relative reduction that was not statistically significant (p = 0.17; the authors note the trial was not powered for hospital or outpatient utilization), alongside a $2.47 return per $1 invested; CAPHE calibrates baseline scenarios to that -30% hospitalization point estimate paired with IMPaCT-informed scenario assumptions for ED visits (-22%) and net 30-day return-stay adjustments alongside HCAI/HCUP unit costs ($600 ED, $7,000 stay, $6,000 return-stay plan claim rates; $2,100 ED, $18,500 stay, $15,000 return-stay hospital bed costs) to model $107,006 in plan claim savings, $291,171 in capitated/risk-hospital bed costs, $182,333 in clinic chronic care, and $10,000 to $63,300 in PQI-92-scaled hospital bed and societal outreach offsets across the 56 unsuppressed counties ($34,900 statewide societal vs. $10,600 direct Medi-Cal medical offset). <a href="#fnref-3" aria-label="Back to reference 3">&uarr;</a>
          </li>
          <li id="endnote-4">
            <a href="https://doi.org/10.1056/NEJMp1405158" target="_blank" rel="noopener noreferrer">Neumann, Cohen &amp; Weinstein (2014), New England Journal of Medicine, 371(9), 796 to 797<span class="visually-hidden"> (opens in a new tab)</span></a>. Documents contemporary U.S. cost-effectiveness convention ($100,000 per QALY willingness-to-pay benchmark, updating the historical $50,000 per QALY rule of thumb) when QALYs are empirically measured; in this story, QALY figures are presented strictly as illustrative planning scenarios rather than empirical threshold tests. <a href="#fnref-4" aria-label="Back to reference 4">&uarr;</a>
          </li>
          <li id="endnote-5">
            <a href="https://data.chhs.ca.gov/dataset/medi-cal-certified-eligibles-data-tables" target="_blank" rel="noopener noreferrer">California Health and Human Services (CHHS) Open Data Portal: DHCS Medi-Cal Certified Eligibles (2026)<span class="visually-hidden"> (opens in a new tab)</span></a>. County certified adult (8,744,615) and total (13,267,227) Medi-Cal enrollment counts across all 58 counties. <a href="#fnref-5" aria-label="Back to reference 5">&uarr;</a>
          </li>
          <li id="endnote-6">
            <a href="https://www.census.gov/programs-surveys/popest.html" target="_blank" rel="noopener noreferrer">U.S. Census Bureau Decennial Census &amp; County Population Estimates (2020 Census baseline)<span class="visually-hidden"> (opens in a new tab)</span></a>. County total resident population denominators (${fmtInt(totalCensusPop)} residents across 58 California counties in the 2020 U.S. Census file). <a href="#fnref-6" aria-label="Back to reference 6">&uarr;</a>
          </li>
          <li id="endnote-7">
            <a href="https://doi.org/10.1001/jama.2016.12195" target="_blank" rel="noopener noreferrer">Sanders, Neumann, Basu et al. (2016), Journal of the American Medical Association (JAMA), 316(10), 1093 to 1103<span class="visually-hidden"> (opens in a new tab)</span></a> (Second Panel on Cost-Effectiveness in Health and Medicine) establishes equal 3% annual discounting of costs and health outcomes over a matched time horizon (two-year present-value factor 1/1.03 + 1/1.03&sup2; = 1.913470). The per-adult QALY inputs (50% chronic disease at 0.025, 30% behavioral health at 0.040, and 20% social-needs navigation at 0.020 = 0.0285 illustrative QALYs/adult/yr, or 0.054534 unrounded / 0.0545 rounded to four decimals discounted over two years, yielding +3.00, +4.09, and +8.18 illustrative QALYs for 55, 75, and 150 adults rounded to two decimals) are illustrative CAPHE planning assumptions rather than empirically estimated treatment effects from a California CHW trial. <a href="#fnref-7" aria-label="Back to reference 7">&uarr;</a>
          </li>
          <li id="endnote-8">
            <a href="https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-C/part-440/subpart-A/section-440.130" target="_blank" rel="noopener noreferrer">42 CFR Section 440.130(c) (Medicaid Preventive Services)<span class="visually-hidden"> (opens in a new tab)</span></a>, <a href="https://www.dhcs.ca.gov/providers-partners/faqs-for-medi-cal-community-health-worker-services-billing/" target="_blank" rel="noopener noreferrer">DHCS FAQs for Medi-Cal CHW Services: Billing (Questions 2, 5 to 7, 12, 15, 16, and 18)<span class="visually-hidden"> (opens in a new tab)</span></a>, <a href="https://www.dhcs.ca.gov/providers-partners/community-health-worker-faqs-for-hcpcs-codes-g0019-and-g0022/" target="_blank" rel="noopener noreferrer">DHCS CHW FAQs for HCPCS Codes G0019 and G0022 (Questions 2, 7, 9, and 12)<span class="visually-hidden"> (opens in a new tab)</span></a>, <a href="https://www.dhcs.ca.gov/wp-content/uploads/2026/07/SPA-25-0016-Approval.pdf" target="_blank" rel="noopener noreferrer">DHCS SPA 25-0016 Approval (effective April 1, 2025)<span class="visually-hidden"> (opens in a new tab)</span></a>, <a href="https://www.dhcs.ca.gov/CalAIM/ECM/Pages/Home.aspx" target="_blank" rel="noopener noreferrer">DHCS CalAIM Enhanced Care Management (ECM) Policy Guide<span class="visually-hidden"> (opens in a new tab)</span></a>, <a href="https://www.dhcs.ca.gov/provgovpart/Pages/CMAA.aspx" target="_blank" rel="noopener noreferrer">DHCS CMAA &amp; TCM<span class="visually-hidden"> (opens in a new tab)</span></a>, and <a href="https://www.dhcs.ca.gov/CalAIM/Pages/Behavioral-Health-Payment-Reform.aspx" target="_blank" rel="noopener noreferrer">DHCS Behavioral Health Payment Reform (BHPR)<span class="visually-hidden"> (opens in a new tab)</span></a>. Together with the Medi-Cal Provider Manual: Community Health Worker (CHW) Preventive Services (pp. 4 to 5 and 21), documents supervising-provider claim submission, the 2,000-hour paid-or-volunteer CHW work experience qualification option, direct &ge; 16-minute member billing (including member Medi-Cal renewals and CalFresh/CalWORKs navigation) vs. non-billable ($0) help for applicants whose Medi-Cal eligibility is denied or unapproved, &lt; 16-minute calls, texts, non-present coordination, unenrolled outreach, and transport under CPT 98960 to 98962; G0019 and G0022 limits; CMS ownership of the G0019 initiating-visit requirement vs. DHCS code and lowest-locality rate choices; and sister-program eligibility gates. <a href="#fnref-8" aria-label="Back to reference 8">&uarr;</a>
          </li>
          <li id="endnote-9">
            <a href="https://www.kff.org/medicaid/state-policies-for-expanding-medicaid-coverage-of-community-health-worker-chw-services/" target="_blank" rel="noopener noreferrer">Haldar &amp; Hinton (2023), State Policies for Expanding Medicaid Coverage of Community Health Worker (CHW) Services, KFF (formerly Kaiser Family Foundation)<span class="visually-hidden"> (opens in a new tab)</span></a>. Reports findings from KFF's 22nd annual Medicaid budget survey showing that 29 of 48 responding state Medicaid programs authorized Medicaid payment for CHW services as of July 1, 2022. <a href="#fnref-9" aria-label="Back to reference 9">&uarr;</a>
          </li>
        </ol>

        <div style="margin-top: 1.5rem; padding-top: 1.15rem; border-top: 1px solid var(--story-border-soft);">
          <h3 style="font-size: 1.05rem; margin-bottom: 0.5rem;">Related CAPHE Case Studies and County Tools</h3>
          <ul class="related-tools-grid">
            <li><a href="/case-studies/chw-health-outcomes" style="font-weight: 600; text-decoration: underline;">Per-Visit Medi-Cal Rates Cover Only a Small Fraction of County Living-Wage CHW Salaries</a> (full four-model comparative evaluation)</li>
            <li><a href="/tools/access-explorer" style="font-weight: 600; text-decoration: underline;">Medi-Cal Provider Access Explorer</a> (58-county provider participation and Geographic Practice Cost Index, or GPCI, overlays across six specialties)</li>
            <li><a href="/case-studies/cost-effectiveness-ratio" style="font-weight: 600; text-decoration: underline;">Cost-Effectiveness Ratios Across Program Horizons</a> (Year-1 startup costs vs. multi-year operating cost per QALY)</li>
            <li><a href="/resources/health-economics-data-sources" style="font-weight: 600; text-decoration: underline;">Health Economics Data Sources Directory</a> (official portals for Centers for Medicare &amp; Medicaid Services (CMS), HCAI, AHRQ HCUP, BLS QCEW, and CHHS Open Data)</li>
          </ul>
        </div>
      </div>
    </section>
  </main>

  <footer class="footer">
    <div class="container">
      <div class="footer-grid">
        <div>
          <div class="footer-brand">CAPHE</div>
          <p style="color: #E2E8F0; line-height: 1.6;">
            California Association of Public Health Economists. Advancing rigorous health economics methods for county and state public health decision-making.
          </p>
        </div>
        <div>
          <h4>Programs</h4>
          <a href="/programs#peer-review">Peer Review Sessions</a>
          <a href="/programs#working-groups">Working Groups</a>
          <a href="/past-events">Past Events</a>
        </div>
        <div>
          <h4>Resources</h4>
          <a href="/case-studies">Case Studies</a>
          <a href="/resources/health-economics-data-sources">Data Sources</a>
          <a href="/tools/access-explorer">Access Explorer</a>
          <a href="/tools/chw-county-story">CHW County Briefing</a>
        </div>
        <div>
          <h4>Connect</h4>
          <a href="/about">About Us</a>
          <a href="/contact">Contact</a>
          <a href="/membership">Membership</a>
        </div>
      </div>
      <div class="footer-bottom">
        <p style="color: #CBD5E1;">&copy; 2026 California Association of Public Health Economists. All rights reserved.</p>
        <p style="margin-top: 0.5rem; font-size: 0.875rem;">
          <a href="/privacy" style="color: #E2E8F0;">Privacy Policy</a> &middot;
          <a href="/terms" style="color: #E2E8F0;">Terms of Use</a>
        </p>
      </div>
    </div>
  </footer>

  <script src="/src/frontend/js/main.js"></script>
  <script>
    (function () {
      'use strict';

      var MODEL_CONSTANTS = (function () {
        var cpt98960 = 26.66;
        var pv2Yr = (1 / 1.03) + (1 / Math.pow(1.03, 2));
        var annualQalyPerAdult = 0.50 * 0.025 + 0.30 * 0.040 + 0.20 * 0.020;
        var twoYrQalyPerAdult = Number((annualQalyPerAdult * pv2Yr).toFixed(4));
        return {
          CPT_98960_RATE: cpt98960,
          SCEN1_PLAN_OFFSET: 107006,
          SCEN2_BED_OFFSET: 291171,
          SCEN3_CLINIC_OFFSET: 182333,
          SCEN12_VISIT_LOW: Math.round(213 * cpt98960),
          SCEN12_VISIT_HIGH: Math.round(320 * cpt98960),
          SCEN3_VISIT_FIXED: Math.round(1467 * cpt98960),
          SCEN4_VISIT_LOW: Math.round(107 * cpt98960),
          SCEN4_VISIT_HIGH: Math.round(200 * cpt98960),
          ANNUAL_QALY_PER_ADULT: annualQalyPerAdult,
          TWO_YR_QALY_PER_ADULT: twoYrQalyPerAdult,
          SCEN12_QALYS: Number((55 * twoYrQalyPerAdult).toFixed(2)),
          SCEN3_QALYS: Number((75 * twoYrQalyPerAdult).toFixed(2)),
          SCEN4_QALYS: Number((150 * twoYrQalyPerAdult).toFixed(2)),
          PV_2YR: pv2Yr,
          MAX_BAR_USD: 380000,
          MAX_BAR_PX: 304
        };
      })();

      var STEP_CONFIGS = {
        1: {
          scene: 'gap',
          pill: 'Page 1 of 5',
          shortTitle: 'Visit Pay Gap',
          provClass: 'prov-modeled',
          provHtml: '<span aria-hidden="true">&#9679;</span> Observed + <span aria-hidden="true">&#9650;</span> Modeled',
          title: '1-on-1 Visit Hours Needed at $26.66 vs. 2,080 Paid Work Hours',
          spotlights: ['San Francisco', 'Santa Clara', 'Fresno']
        },
        2: {
          scene: 'rules',
          pill: 'Page 2 of 5',
          shortTitle: 'Program Limits',
          provClass: 'prov-observed',
          provHtml: '<span aria-hidden="true">&#9679;</span> Observed Data',
          title: 'Standalone CHW Claims vs. Gated Medi-Cal Sister Programs',
          spotlights: ['San Francisco', 'Santa Clara', 'Fresno']
        },
        3: {
          scene: 'map',
          pill: 'Page 3 of 5',
          shortTitle: 'Need vs. Cost',
          provClass: 'prov-observed',
          provHtml: '<span aria-hidden="true">&#9679;</span> Observed Data',
          title: '58-County Preventable Stays, Living-Wage Costs, and Medi-Cal Share',
          spotlights: ['Butte', 'Tulare', 'Fresno', 'San Mateo']
        },
        4: {
          scene: 'incidence',
          pill: 'Page 4 of 5',
          shortTitle: 'Unshared Savings',
          provClass: 'prov-modeled',
          provHtml: '<span aria-hidden="true">&#9670;</span> Assumed + <span aria-hidden="true">&#9650;</span> Modeled',
          title: 'Full-Time Role Cost & Visit Claims vs. Plan and Hospital Stay Savings',
          spotlights: ['San Francisco', 'San Mateo', 'Santa Clara', 'Los Angeles', 'Butte']
        },
        5: {
          scene: 'horizons',
          pill: 'Page 5 of 5',
          shortTitle: '2-Year Outreach',
          provClass: 'prov-assumed',
          provHtml: '<span aria-hidden="true">&#9670;</span> Assumed + <span aria-hidden="true">&#9650;</span> Modeled',
          title: 'Year-1 Outreach Cash vs. Matched Two-Year Health Costs',
          spotlights: ['Butte', 'Fresno', 'San Mateo']
        }
      };

      var LAYER_META = {
        cost: {
          heading: 'Modeled Loaded CHW Cost (BLS-Scaled)',
          bins: [
            { color: '#BFDBFE', label: '$92,684 min tier', count: '36 counties' },
            { color: '#60A5FA', label: '$92.9K to $99K', count: '12 counties' },
            { color: '#2563EB', label: '$99K to $105K', count: '6 counties' },
            { color: '#0041A5', label: '$105K to $115K', count: '2 counties' },
            { color: '#002255', label: '$115K to $122.1K', count: '2 counties' }
          ],
          colorFor: function (c) {
            var v = c.chw_loaded_cost;
            if (v <= 92684) return '#BFDBFE';
            if (v < 99000) return '#60A5FA';
            if (v < 105000) return '#2563EB';
            if (v < 115000) return '#0041A5';
            return '#002255';
          },
          formatCounty: function (name, c) {
            var visitHrs = Math.round(c.chw_loaded_cost / 53.32);
            return '$' + fmtInt(c.chw_loaded_cost) + ' modeled loaded worker cost (' + fmtInt(visitHrs) + ' 1-on-1 visit hrs/yr at $26.66)';
          }
        },
        mcal: {
          heading: 'Adult Medi-Cal Ratio (2026 / 2024 Pop)',
          bins: [
            { color: '#CCFBF1', label: '14.4% to 19.9%', count: '8 counties' },
            { color: '#5EEAD4', label: '20.0% to 27.9%', count: '22 counties' },
            { color: '#14B8A6', label: '28.0% to 34.9%', count: '11 counties' },
            { color: '#0F766E', label: '35.0% to 39.9%', count: '13 counties' },
            { color: '#115E59', label: '40.0% to 48.2%', count: '4 counties' }
          ],
          colorFor: function (c) {
            var pct = (c.medi_cal_adults_2026 / c.adult_pop_2024) * 100;
            if (pct < 20) return '#CCFBF1';
            if (pct < 28) return '#5EEAD4';
            if (pct < 35) return '#14B8A6';
            if (pct < 40) return '#0F766E';
            return '#115E59';
          },
          formatCounty: function (name, c) {
            var pct = ((c.medi_cal_adults_2026 / c.adult_pop_2024) * 100).toFixed(1);
            return pct + '% (2026 DHCS / 2024 18+ pop; ' + fmtInt(c.medi_cal_adults_2026) + ' Medi-Cal adults)';
          }
        },
        pqi: {
          heading: 'Preventable Stays / 100K (2024 PQI 90)',
          bins: [
            { color: '#E2E8F0', label: 'Suppressed (<11 stays)', count: '2 counties' },
            { color: '#FDE68A', label: '298 to 749 / 100K', count: '17 counties' },
            { color: '#F59E0B', label: '750 to 999 / 100K', count: '18 counties' },
            { color: '#D97706', label: '1,000 to 1,199', count: '11 counties' },
            { color: '#9A3412', label: '1,200 to 1,579.6', count: '10 counties' }
          ],
          colorFor: function (c) {
            var r = c.pqi90_rate;
            if (c.pqi90_count === 0) return '#E2E8F0';
            if (r < 750) return '#FDE68A';
            if (r < 1000) return '#F59E0B';
            if (r < 1200) return '#D97706';
            return '#9A3412';
          },
          formatCounty: function (name, c) {
            if (c.pqi90_count === 0) return 'Suppressed (<11 stays across ' + fmtInt(c.adult_pop_2024) + ' adults; PQI 91 logs ' + fmtInt(c.pqi91_count) + ')';
            return c.pqi90_rate.toLocaleString('en-US') + ' stays per 100K (' + fmtInt(c.pqi90_count) + ' stays)';
          }
        },
        netcash: {
          heading: 'Modeled Plan Offset Minus Cost',
          bins: [
            { color: '#D97706', label: '-$15.1K to -$5.9K', count: '3 counties' },
            { color: '#5EEAD4', label: '+$1.1K to +$8.0K', count: '7 counties' },
            { color: '#0D9488', label: '+$8.0K to +$14.0K', count: '11 counties' },
            { color: '#0F766E', label: '+$14.0K to +$14.3K', count: '37 counties' }
          ],
          colorFor: function (c) {
            var net = MODEL_CONSTANTS.SCEN1_PLAN_OFFSET - c.chw_loaded_cost;
            if (net < 0) return '#D97706';
            if (net < 8000) return '#5EEAD4';
            if (net < 14000) return '#0D9488';
            return '#0F766E';
          },
          formatCounty: function (name, c) {
            var net = MODEL_CONSTANTS.SCEN1_PLAN_OFFSET - c.chw_loaded_cost;
            var sign = net >= 0 ? '+$' : '-$';
            return sign + fmtInt(Math.abs(net)) + ' modeled health plan claim offset balance ($107,006 IMPaCT-informed modeled plan savings minus cost)';
          }
        },
        icer: {
          heading: 'Modeled 2-Yr $/Illus. QALY',
          bins: [
            { color: '#E2E8F0', label: 'Suppressed (not modeled)', count: '2 counties' },
            { color: '#0F766E', label: '$5.6K to $9.9K', count: '10 counties' },
            { color: '#14B8A6', label: '$10.0K to $12.9K', count: '16 counties' },
            { color: '#2563EB', label: '$13.0K to $15.9K', count: '21 counties' },
            { color: '#003080', label: '$16.0K to $22.2K', count: '9 counties' }
          ],
          colorFor: function (c) {
            if (c.pqi92_count === 0) return '#E2E8F0';
            var net2Yr = Math.round(c.chw_promotora_cost * MODEL_CONSTANTS.PV_2YR) - Math.round(c.scen4_gross_societal_offset * MODEL_CONSTANTS.PV_2YR);
            var icer = Math.round(net2Yr / MODEL_CONSTANTS.SCEN4_QALYS);
            if (icer < 10000) return '#0F766E';
            if (icer < 13000) return '#14B8A6';
            if (icer < 16000) return '#2563EB';
            return '#003080';
          },
          formatCounty: function (name, c) {
            if (c.pqi92_count === 0) return 'Suppressed (not modeled; HCAI PQI 92 <11 stays)';
            var net2Yr = Math.round(c.chw_promotora_cost * MODEL_CONSTANTS.PV_2YR) - Math.round(c.scen4_gross_societal_offset * MODEL_CONSTANTS.PV_2YR);
            var icer = Math.round(net2Yr / MODEL_CONSTANTS.SCEN4_QALYS);
            return '$' + fmtInt(icer) + ' modeled 2-yr ongoing cost per illustrative QALY (+8.18 assumed QALYs)';
          }
        }
      };

      var chwBenchmarks = null;
      var censusPop = null;
      var totalStateCensusPop = ${totalCensusPop};
      var activeStep = 1;
      var activeScene = 'gap';
      var activeLayer = 'pqi';
      var selectedCounty = 'STATEWIDE';
      var focusedCounty = null;
      var benchmarkLoadFailed = false;
      var lastCitationTrigger = null;
      var announceTimer = null;

      var LIGHT_FILLS = {
        '#BFDBFE': true,
        '#60A5FA': true,
        '#CCFBF1': true,
        '#5EEAD4': true,
        '#14B8A6': true,
        '#E2E8F0': true,
        '#FDE68A': true,
        '#F59E0B': true,
        '#D97706': true
      };

      function fmtInt(n) {
        return Math.round(n).toLocaleString('en-US');
      }

      function prefersReducedMotion() {
        return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      }

      function openAncestorDetailsAndFocus(hash) {
        if (!hash || hash.charAt(0) !== '#') return false;
        var target = document.getElementById(hash.slice(1));
        if (!target) return false;
        var node = target;
        while (node && node !== document.body) {
          if (node.tagName === 'DETAILS') node.open = true;
          node = node.parentElement;
        }
        if (target.tagName === 'SECTION') {
          var accordion = target.querySelector('details.section-accordion');
          if (accordion) accordion.open = true;
        }
        var parentPanel = target.closest('.storybook-panel');
        if (parentPanel && parentPanel.hidden) {
          var panelStep = Number((parentPanel.id || '').replace('story-panel-', ''));
          if (panelStep) activateStep(panelStep, false, false);
        }
        if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
        target.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'center' });
        target.focus({ preventScroll: true });
        return true;
      }

      function announce(msg) {
        var el = document.getElementById('sr-step-announcer');
        if (!el) return;
        if (announceTimer) clearTimeout(announceTimer);
        announceTimer = setTimeout(function () {
          el.textContent = '';
          setTimeout(function () { el.textContent = msg; }, 30);
        }, 160);
      }

      function syncResponsiveScenePlacement() {
        var rootPx = parseFloat(window.getComputedStyle(document.documentElement).fontSize) || 16;
        var effectiveRemW = window.innerWidth / rootPx;
        var isStacked = effectiveRemW <= 67.5 || (window.matchMedia && window.matchMedia('(max-width: 67.5rem)').matches);
        var isCompactRem = effectiveRemW <= 48 || (window.matchMedia && window.matchMedia('(max-width: 48rem)').matches);
        document.body.classList.toggle('is-stacked-rem', isStacked);
        document.body.classList.toggle('is-compact-rem', isCompactRem);
      }

      function showTooltipForPath(pathEl, clientX, clientY) {
        var tooltip = document.getElementById('map-tooltip');
        var frame = document.getElementById('map-frame');
        if (!chwBenchmarks || !pathEl || !tooltip || !frame) return;
        var name = pathEl.getAttribute('data-county');
        var c = chwBenchmarks.counties[name];
        if (!c) return;
        var meta = LAYER_META[activeLayer] || LAYER_META.pqi;
        tooltip.innerHTML = '<strong>' + name + ' County</strong><br>' + meta.formatCounty(name, c);
        tooltip.classList.remove('hidden');
        var frameRect = frame.getBoundingClientRect();
        var maxLeft = Math.max(8, frameRect.width - 202);
        if (typeof clientX === 'number' && typeof clientY === 'number') {
          tooltip.style.left = Math.min(maxLeft, Math.max(8, clientX - frameRect.left + 12)) + 'px';
          tooltip.style.top = Math.max(8, clientY - frameRect.top - 42) + 'px';
        } else {
          var pRect = pathEl.getBoundingClientRect();
          tooltip.style.left = Math.max(8, Math.min(maxLeft, pRect.left - frameRect.left + 10)) + 'px';
          tooltip.style.top = Math.max(8, pRect.top - frameRect.top - 36) + 'px';
        }
      }

      function syncOrHideTooltip(requireSelectedMatch) {
        var tooltip = document.getElementById('map-tooltip');
        if (!tooltip) return;
        var activeEl = document.activeElement;
        var mapVisible = (activeScene === 'map');
        if (mapVisible && activeEl && activeEl.matches && activeEl.matches('#ca-counties path[data-county]')) {
          if (requireSelectedMatch && activeEl.getAttribute('data-county') !== selectedCounty) {
            focusedCounty = null;
            renderHighlightOverlay();
            tooltip.classList.add('hidden');
            return;
          }
          showTooltipForPath(activeEl);
        } else {
          tooltip.classList.add('hidden');
        }
      }

      function renderLegend(layerKey) {
        var meta = LAYER_META[layerKey] || LAYER_META.pqi;
        document.getElementById('legendHeading').textContent = meta.heading;
        var container = document.getElementById('legendItems');
        container.innerHTML = meta.bins.map(function (b) {
          return '<div class="legend-row">' +
            '<span class="legend-swatch-wrap"><span class="legend-swatch" style="background:' + b.color + ';"></span>' + b.label + '</span>' +
            '<span class="legend-count">' + b.count.replace(' counties', '') + '</span>' +
            '</div>';
        }).join('');
      }

      function appendOverlayPath(overlay, d, stroke, width, dash) {
        var pathEl = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        pathEl.setAttribute('d', d);
        pathEl.setAttribute('fill', 'none');
        pathEl.setAttribute('stroke', stroke);
        pathEl.setAttribute('stroke-width', String(width));
        pathEl.setAttribute('vector-effect', 'non-scaling-stroke');
        if (dash) pathEl.setAttribute('stroke-dasharray', dash);
        overlay.appendChild(pathEl);
      }

      var MAP_CALLOUT_PRESETS = {
        pqi: [
          ['Butte: 1,580 / 100K', 'Highest stay rate'],
          ['San Mateo: 569 / 100K', 'Low coastal rate']
        ],
        cost: [
          ['36 Counties: $92,684', '1,738 visit hrs/yr'],
          ['SF & San Mateo: $122.1K', '2,290 visit hrs/yr']
        ],
        mcal: [
          ['Tulare: 48.2% adults', '165,553 on Medi-Cal'],
          ['San Mateo: 17.2%', 'Low coastal share']
        ],
        netcash: [
          ['Butte: +$14,322 net', '55 counties positive'],
          ['San Mateo: -$15,105', '+$169K bed savings']
        ],
        icer: [
          ['Butte: $5,645 / yr', 'Lowest 2-yr cost'],
          ['San Mateo: $22,190', 'Highest 2-yr cost']
        ]
      };

      function updateMapCallouts(layerKey) {
        var rows = MAP_CALLOUT_PRESETS[layerKey] || MAP_CALLOUT_PRESETS.pqi;
        for (var i = 0; i < 2; i++) {
          var t = document.getElementById('mapCallTitle' + (i + 1));
          var s = document.getElementById('mapCallSub' + (i + 1));
          var mt = document.getElementById('mobMapCallTitle' + (i + 1));
          var ms = document.getElementById('mobMapCallSub' + (i + 1));
          if (t && rows[i]) t.textContent = rows[i][0];
          if (s && rows[i]) s.textContent = rows[i][1];
          if (mt && rows[i]) mt.textContent = rows[i][0];
          if (ms && rows[i]) ms.textContent = rows[i][1];
        }
        var line1 = document.getElementById('mapCallLine1');
        var dot1 = document.getElementById('mapCallDot1');
        if (line1 && dot1) {
          var cx1 = (layerKey === 'mcal') ? '408' : '213';
          var cy1 = (layerKey === 'mcal') ? '576' : '233';
          line1.setAttribute('x1', cx1);
          line1.setAttribute('y1', cy1);
          dot1.setAttribute('cx', cx1);
          dot1.setAttribute('cy', cy1);
        }
      }

      function renderMapColors() {
        if (!chwBenchmarks) return;
        var meta = LAYER_META[activeLayer] || LAYER_META.pqi;
        var paths = document.querySelectorAll('#ca-counties path[data-county]');
        paths.forEach(function (p) {
          var name = p.getAttribute('data-county');
          var c = chwBenchmarks.counties[name];
          if (!c) return;
          var fillHex = meta.colorFor(c);
          p.style.fill = fillHex;
          p.style.stroke = LIGHT_FILLS[fillHex] ? '#475569' : '#F8FAFC';
          var isSel = (selectedCounty === name);
          p.setAttribute('aria-pressed', isSel ? 'true' : 'false');
          p.setAttribute('aria-label', name + ' County: ' + meta.formatCounty(name, c));
        });
        updateMapCallouts(activeLayer);
        renderHighlightOverlay();
      }

      function renderHighlightOverlay() {
        var overlay = document.getElementById('ca-highlights-overlay');
        if (!overlay) return;
        overlay.innerHTML = '';
        var cfg = STEP_CONFIGS[activeStep] || STEP_CONFIGS[1];
        var spots = (activeStep === 3 && activeLayer === 'mcal') ? ['Tulare', 'San Mateo'] : (cfg.spotlights || []);

        spots.forEach(function (countyName) {
          if (countyName === selectedCounty || countyName === focusedCounty) return;
          var slug = countyName.toLowerCase().replace(/\\s+/g, '-');
          var src = document.getElementById('county-' + slug);
          if (!src) return;
          var d = src.getAttribute('d');
          appendOverlayPath(overlay, d, '#FFFFFF', 4.2, null);
          appendOverlayPath(overlay, d, '#0F172A', 2.0, '5,3');
        });

        if (selectedCounty && selectedCounty !== 'STATEWIDE') {
          var selSlug = selectedCounty.toLowerCase().replace(/\\s+/g, '-');
          var selSrc = document.getElementById('county-' + selSlug);
          if (selSrc) {
            var selD = selSrc.getAttribute('d');
            appendOverlayPath(overlay, selD, '#FFFFFF', 5.8, null);
            appendOverlayPath(overlay, selD, '#0F172A', 2.8, null);
          }
        }

        if (focusedCounty) {
          var focSlug = focusedCounty.toLowerCase().replace(/\\s+/g, '-');
          var focSrc = document.getElementById('county-' + focSlug);
          if (focSrc) {
            var focD = focSrc.getAttribute('d');
            appendOverlayPath(overlay, focD, '#FFFFFF', 6.4, null);
            appendOverlayPath(overlay, focD, '#0041A5', 3.0, null);
          }
        }
      }

      function syncMapStageBadge() {
        if (activeStep !== 3) return;
        var provBadge = document.getElementById('stageProvBadge');
        var isModeledLayer = (activeLayer === 'cost' || activeLayer === 'netcash' || activeLayer === 'icer');
        provBadge.className = 'prov-badge ' + (isModeledLayer ? 'prov-modeled' : 'prov-observed');
        provBadge.innerHTML = isModeledLayer
          ? '<span aria-hidden="true">&#9670;</span> Assumed + <span aria-hidden="true">&#9650;</span> Modeled'
          : '<span aria-hidden="true">&#9679;</span> Observed Data';
      }

      function syncLayerButtons() {
        document.querySelectorAll('.metric-pill-btn[data-layer]').forEach(function (btn) {
          var isAct = btn.getAttribute('data-layer') === activeLayer;
          btn.classList.toggle('is-active', isAct);
          btn.setAttribute('aria-pressed', isAct ? 'true' : 'false');
        });
        syncMapStageBadge();
      }

      function updateAllVisualScenes() {
        if (!chwBenchmarks) return;
        var isState = (!selectedCounty || selectedCounty === 'STATEWIDE');
        var c = isState ? chwBenchmarks.counties.STATEWIDE : (chwBenchmarks.counties[selectedCounty] || chwBenchmarks.counties.STATEWIDE);
        var label = isState ? 'California Statewide' : (selectedCounty + ' County');
        var shortLabel = isState ? 'Statewide' : selectedCounty;

        document.getElementById('btnResetStatewide').classList.toggle('hidden', isState);
        document.getElementById('mapRailCountyTitle').textContent = label;

        var selHrs = Math.round(c.chw_loaded_cost / 53.32);
        var mcalPct = ((c.medi_cal_adults_2026 / c.adult_pop_2024) * 100).toFixed(1);
        var s1Net = MODEL_CONSTANTS.SCEN1_PLAN_OFFSET - c.chw_loaded_cost;
        var s1Str = (s1Net >= 0 ? '+$' : '-$') + fmtInt(Math.abs(s1Net));
        var isSupp = (c.pqi90_count === 0);
        var isPqi92Supp = (c.pqi92_count === 0);
        var s4Cost2Yr = Math.round(c.chw_promotora_cost * MODEL_CONSTANTS.PV_2YR);
        var s4Off2Yr = Math.round(c.scen4_gross_societal_offset * MODEL_CONSTANTS.PV_2YR);
        var s4Net2Yr = s4Cost2Yr - s4Off2Yr;
        var s4Icer = Math.round(s4Net2Yr / MODEL_CONSTANTS.SCEN4_QALYS);
        var pqiStr = isSupp ? 'Suppressed (<11 stays)' : (c.pqi90_rate.toLocaleString('en-US') + ' / 100K (' + fmtInt(c.pqi90_count) + ')');
        var twoYrSpotStr = isPqi92Supp ? 'Suppressed (not modeled)' : ('$' + fmtInt(s4Icer) + ' / Quality-Adjusted Life Year (QALY)');
        var sharedMinNote = (!isState && c.chw_loaded_cost === 92684) ? ' (shared 36-county $48K minimum)' : '';

        document.getElementById('selectedSpotlightBody').innerHTML =
          '<strong>Modeled cost:</strong> $' + fmtInt(c.chw_loaded_cost) + '/yr (' + fmtInt(selHrs) + ' visit hrs)' + sharedMinNote + '<br>' +
          '<strong>Medi-Cal:</strong> ' + mcalPct + '% (2026/2024 pop; ' + fmtInt(c.medi_cal_adults_2026) + ')<br>' +
          '<strong>Stays:</strong> ' + pqiStr + '<br>' +
          '<strong>Modeled Plan Net:</strong> ' + s1Str + '<br>' +
          '<strong>Modeled 2-Yr:</strong> ' + twoYrSpotStr;

        // Page 1: Modeled 1-on-1 Visit Hours Needed (modeled cost / observed $26.66 per 30m = $53.32/hr vs. 2,080 paid work hrs)
        var selBarW = Math.max(120, Math.min(480, Math.round(selHrs * 0.20)));
        var exceedsWorkYr = selHrs > 2080;
        document.getElementById('gapMidRowLabel').textContent = shortLabel;
        var gapBarSel = document.getElementById('gapBarSelected');
        gapBarSel.setAttribute('width', String(selBarW));
        gapBarSel.setAttribute('fill', exceedsWorkYr ? '#9A3412' : '#003080');
        document.getElementById('gapSelectedVal').textContent = fmtInt(selHrs) + ' hrs ($' + fmtInt(c.chw_loaded_cost) + ')';

        document.getElementById('mobGapMidLabel').textContent = label;
        var mobMidVal = document.getElementById('mobGapMidVal');
        mobMidVal.textContent = fmtInt(selHrs) + ' hrs ($' + fmtInt(c.chw_loaded_cost) + (exceedsWorkYr ? ' \u00b7 +' + fmtInt(selHrs - 2080) + 'h over 2,080h)' : ')');
        mobMidVal.style.color = exceedsWorkYr ? '#9A3412' : '#0F172A';
        var mobMidBar = document.getElementById('mobGapMidBar');
        mobMidBar.style.width = Math.min(100, (selHrs / 2400) * 100).toFixed(1) + '%';
        mobMidBar.style.background = exceedsWorkYr ? '#9A3412' : '#003080';

        // Page 4: Role Cost vs. Stay Savings ($0..$300K -> 228px desktop SVG / % width rem HTML card)
        var workerPayStr = 'Full-time role: $' + fmtInt(c.chw_loaded_cost);
        var gapStr = 'Unfunded: $' + fmtInt(c.chw_loaded_cost - MODEL_CONSTANTS.SCEN12_VISIT_HIGH);
        document.getElementById('incWorkerCostTxt').textContent = workerPayStr;
        document.getElementById('incWorkerBar').setAttribute('width', String(Math.round((c.chw_loaded_cost / 300000) * 228)));
        document.getElementById('incVisitFeeTxt').textContent = 'Visit claims: $' + fmtInt(MODEL_CONSTANTS.SCEN12_VISIT_HIGH) + ' max';
        document.getElementById('incAgencyGapBig').textContent = gapStr;
        var planNetEl = document.getElementById('incPlanNetTxt');
        var planNetBox = document.getElementById('incPlanNetBox');
        planNetEl.textContent = 'Plan net: ' + s1Str;
        planNetEl.setAttribute('fill', s1Net >= 0 ? '#115E59' : '#9A3412');
        if (planNetBox) {
          planNetBox.setAttribute('fill', s1Net >= 0 ? '#F0FDFA' : '#FFF7ED');
          planNetBox.setAttribute('stroke', s1Net >= 0 ? '#5EEAD4' : '#FDBA74');
        }
        document.getElementById('mobIncWorkerTxt').textContent = workerPayStr;
        document.getElementById('mobIncWorkerBar').style.width = ((c.chw_loaded_cost / 300000) * 100).toFixed(1) + '%';
        document.getElementById('mobIncGapTxt').textContent = gapStr;
        var mobPlanNetEl = document.getElementById('mobIncPlanNetTxt');
        mobPlanNetEl.textContent = 'Plan net: ' + s1Str;
        mobPlanNetEl.classList.toggle('is-negative', s1Net < 0);

        // Page 5: Two-Year Horizon (Unified $0..$120K -> 300px desktop SVG / % width rem HTML card)
        document.getElementById('horCountyBadge').textContent = label;
        document.getElementById('mobHorCountyBadge').textContent = label;
        var costW = Math.max(8, Math.min(300, Math.round((c.chw_promotora_cost / 120000) * 300)));
        var offW = isPqi92Supp ? 0 : Math.max(8, Math.min(300, Math.round((c.scen4_gross_societal_offset / 120000) * 300)));
        var outPayStr = 'Ongoing cost: $' + fmtInt(c.chw_promotora_cost);
        var hospSavStr = isPqi92Supp ? 'Bed & societal offset: Suppressed' : ('Bed & societal offset: $' + fmtInt(c.scen4_gross_societal_offset));
        var icerBigStr = isPqi92Supp ? 'Suppressed (not modeled)' : ('$' + fmtInt(s4Icer) + ' / healthy year');
        var qalySubStr = isPqi92Supp ? 'HCAI PQI 92 <11 stays' : '+8.18 assumed healthy years';
        document.getElementById('horYr1CostRect').setAttribute('width', String(costW));
        document.getElementById('horYr1CostTxt').textContent = outPayStr;
        document.getElementById('horYr1OffRect').setAttribute('width', String(offW));
        document.getElementById('horYr1OffTxt').textContent = hospSavStr;
        document.getElementById('hor2YrIcerBig').textContent = icerBigStr;
        document.getElementById('hor2YrQalySub').textContent = qalySubStr;
        document.getElementById('mobHorCostRect').style.width = Math.min(100, (c.chw_promotora_cost / 120000) * 100).toFixed(1) + '%';
        document.getElementById('mobHorCostTxt').textContent = outPayStr;
        document.getElementById('mobHorOffRect').style.width = isPqi92Supp ? '0%' : (Math.min(100, (c.scen4_gross_societal_offset / 120000) * 100).toFixed(1) + '%');
        document.getElementById('mobHorOffTxt').textContent = hospSavStr;
        document.getElementById('mobHorIcerBig').textContent = icerBigStr;
        document.getElementById('mobHorQalySub').textContent = qalySubStr;

        var pinGroup = document.getElementById('horGaugePin');
        if (isPqi92Supp) {
          pinGroup.style.display = 'none';
        } else {
          pinGroup.style.display = '';
          var pinX = Math.max(24, Math.min(284, Number((s4Icer * 0.012).toFixed(1))));
          pinGroup.setAttribute('transform', 'translate(' + pinX + ', 0)');
          var pinTxtEl = document.getElementById('horGaugePinTxt');
          pinTxtEl.setAttribute('text-anchor', pinX > 225 ? 'end' : (pinX < 75 ? 'start' : 'middle'));
          pinTxtEl.setAttribute('x', pinX > 225 ? '10' : (pinX < 75 ? '-10' : '0'));
          pinTxtEl.textContent = shortLabel;
        }
      }

      function activateStep(stepNum, shouldAnnounce, focusTab) {
        var cfg = STEP_CONFIGS[stepNum];
        if (!cfg) return;
        activeStep = stepNum;
        activeScene = cfg.scene;
        if (benchmarkLoadFailed) {
          activeLayer = 'cost';
        }

        document.querySelectorAll('.story-tab-btn[data-tab]').forEach(function (btn) {
          var match = Number(btn.getAttribute('data-tab')) === stepNum;
          btn.classList.toggle('is-active', match);
          btn.setAttribute('aria-selected', match ? 'true' : 'false');
          btn.setAttribute('tabindex', match ? '0' : '-1');
          if (match && focusTab) {
            btn.focus({ preventScroll: true });
          }
        });

        document.querySelectorAll('.storybook-panel').forEach(function (panel, idx) {
          var match = (idx + 1) === stepNum;
          panel.classList.toggle('is-active', match);
          panel.hidden = !match;
        });

        document.getElementById('stageStepPill').textContent = cfg.pill;
        var provBadge = document.getElementById('stageProvBadge');
        provBadge.className = 'prov-badge ' + cfg.provClass;
        provBadge.innerHTML = cfg.provHtml;
        document.getElementById('stageTitle').textContent = cfg.title;
        document.getElementById('storyPageIndicator').textContent = cfg.pill + ' \u00B7 ' + cfg.shortTitle;

        var prevBtn = document.getElementById('btnStoryPrev');
        var nextBtn = document.getElementById('btnStoryNext');
        if (prevBtn) prevBtn.disabled = (stepNum <= 1);
        if (nextBtn) {
          nextBtn.disabled = (stepNum >= 5);
          nextBtn.textContent = stepNum < 5
            ? ('Next: ' + STEP_CONFIGS[stepNum + 1].shortTitle + ' \u2192')
            : 'Next \u2192';
        }

        if (activeScene !== 'map') {
          var tt = document.getElementById('map-tooltip');
          if (tt) tt.classList.add('hidden');
        }

        syncLayerButtons();
        renderLegend(activeLayer);
        renderMapColors();
        updateAllVisualScenes();
        syncOrHideTooltip(false);

        if (shouldAnnounce) {
          announce(cfg.pill + ': ' + cfg.title);
        }
      }

      function selectCounty(countyKey, announceSelection) {
        selectedCounty = countyKey || 'STATEWIDE';
        var sel = document.getElementById('topCountySelect');
        if (sel && sel.value !== selectedCounty) {
          sel.value = selectedCounty;
        }
        renderMapColors();
        updateAllVisualScenes();
        syncOrHideTooltip(true);

        if (announceSelection && chwBenchmarks) {
          var c = chwBenchmarks.counties[selectedCounty] || chwBenchmarks.counties.STATEWIDE;
          var label = selectedCounty === 'STATEWIDE' ? c.name : (selectedCounty + ' County');
          announce('Selected ' + label + '. Modeled loaded CHW cost $' + fmtInt(c.chw_loaded_cost) + ' per year.');
        }
      }

      function initInteractions() {
        var tablist = document.querySelector('.storybook-tablist');
        document.querySelectorAll('.story-tab-btn[data-tab]').forEach(function (btn) {
          btn.addEventListener('click', function () {
            var num = Number(btn.getAttribute('data-tab'));
            activateStep(num, true, false);
          });
        });

        if (tablist) {
          tablist.addEventListener('keydown', function (e) {
            var nextNum = null;
            if (e.key === 'ArrowRight') nextNum = activeStep < 5 ? activeStep + 1 : 1;
            else if (e.key === 'ArrowLeft') nextNum = activeStep > 1 ? activeStep - 1 : 5;
            else if (e.key === 'Home') nextNum = 1;
            else if (e.key === 'End') nextNum = 5;
            if (nextNum !== null) {
              e.preventDefault();
              activateStep(nextNum, true, true);
            }
          });
        }

        var prevBtn = document.getElementById('btnStoryPrev');
        var nextBtn = document.getElementById('btnStoryNext');
        if (prevBtn) {
          prevBtn.addEventListener('click', function () {
            if (activeStep > 1) activateStep(activeStep - 1, true, false);
          });
        }
        if (nextBtn) {
          nextBtn.addEventListener('click', function () {
            if (activeStep < 5) activateStep(activeStep + 1, true, false);
          });
        }

        document.querySelectorAll('.metric-pill-btn[data-layer]').forEach(function (btn) {
          btn.addEventListener('click', function () {
            if (benchmarkLoadFailed) return;
            activeLayer = btn.getAttribute('data-layer');
            syncLayerButtons();
            renderLegend(activeLayer);
            renderMapColors();
            syncOrHideTooltip(false);
            var meta = LAYER_META[activeLayer];
            if (meta) announce('Map layer updated to ' + meta.heading);
          });
        });

        document.getElementById('btnResetStatewide').addEventListener('click', function () {
          selectCounty('STATEWIDE', true);
        });

        var topCountySel = document.getElementById('topCountySelect');
        if (topCountySel) {
          topCountySel.addEventListener('change', function (e) {
            selectCounty(e.target.value, true);
          });
        }

        // Citation Return-to-Exact-Caller
        document.querySelectorAll('main a[href^="#endnote-"]').forEach(function (linkEl) {
          linkEl.addEventListener('click', function () {
            lastCitationTrigger = linkEl;
          });
        });
        document.querySelectorAll('.endnotes-list a[href^="#fnref-"]').forEach(function (backLink) {
          backLink.addEventListener('click', function (e) {
            var refNum = (backLink.getAttribute('href') || '').replace('#fnref-', '');
            openAncestorDetailsAndFocus(backLink.getAttribute('href'));
            if (lastCitationTrigger && lastCitationTrigger.getAttribute('href') === '#endnote-' + refNum && document.contains(lastCitationTrigger)) {
              e.preventDefault();
              var parentPanel = lastCitationTrigger.closest('.storybook-panel');
              if (parentPanel && parentPanel.hidden) {
                var panelStep = Number((parentPanel.id || '').replace('story-panel-', ''));
                if (panelStep) activateStep(panelStep, false, false);
              }
              lastCitationTrigger.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'center' });
              lastCitationTrigger.focus({ preventScroll: true });
            }
          });
        });

        document.querySelectorAll('main a[href^="#"]').forEach(function (linkEl) {
          if ((linkEl.getAttribute('href') || '').indexOf('#fnref-') === 0) return;
          linkEl.addEventListener('click', function (e) {
            var href = linkEl.getAttribute('href');
            if (openAncestorDetailsAndFocus(href)) {
              e.preventDefault();
              if (window.history && window.history.pushState) window.history.pushState(null, '', href);
            }
          });
        });

        document.addEventListener('keydown', function (e) {
          if (e.key === 'Escape') {
            var tt = document.getElementById('map-tooltip');
            if (tt) tt.classList.add('hidden');
          }
        });

        // SVG County Map Click, Hover, Focus & Keyboard (Tab + Enter/Space)
        var svg = document.getElementById('ca-map-svg');
        var tooltip = document.getElementById('map-tooltip');

        svg.addEventListener('click', function (e) {
          if (benchmarkLoadFailed) return;
          var p = e.target.closest('path[data-county]');
          if (!p) return;
          selectCounty(p.getAttribute('data-county'), true);
        });

        svg.addEventListener('keydown', function (e) {
          if (e.key === 'Escape') {
            tooltip.classList.add('hidden');
            return;
          }
          if (benchmarkLoadFailed) return;
          var p = e.target.closest('path[data-county]');
          if (!p) return;
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            selectCounty(p.getAttribute('data-county'), true);
          }
        });

        svg.addEventListener('mousemove', function (e) {
          if (benchmarkLoadFailed) return;
          var p = e.target.closest('path[data-county]');
          if (!p) {
            tooltip.classList.add('hidden');
            return;
          }
          showTooltipForPath(p, e.clientX, e.clientY);
        });

        svg.addEventListener('mouseleave', function () {
          tooltip.classList.add('hidden');
        });

        svg.addEventListener('focusin', function (e) {
          var p = e.target.closest('path[data-county]');
          if (p) {
            focusedCounty = p.getAttribute('data-county');
            renderHighlightOverlay();
            showTooltipForPath(p);
          }
        });

        svg.addEventListener('focusout', function () {
          focusedCounty = null;
          renderHighlightOverlay();
          tooltip.classList.add('hidden');
        });

        if (window.matchMedia) {
          var mq = window.matchMedia('(max-width: 67.5rem)');
          if (mq.addEventListener) {
            mq.addEventListener('change', syncResponsiveScenePlacement);
          } else if (mq.addListener) {
            mq.addListener(syncResponsiveScenePlacement);
          }
        }
        window.addEventListener('resize', syncResponsiveScenePlacement);
        if ('MutationObserver' in window) {
          var rootObserver = new MutationObserver(syncResponsiveScenePlacement);
          rootObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'class'] });
        }
      }

      function populateCountyDropdowns() {
        if (!chwBenchmarks) return;
        var names = Object.keys(chwBenchmarks.counties).filter(function (k) { return k !== 'STATEWIDE'; }).sort();
        var sel = document.getElementById('topCountySelect');
        if (!sel) return;
        var frag = document.createDocumentFragment();
        names.forEach(function (name) {
          var opt = document.createElement('option');
          opt.value = name;
          opt.textContent = name + ' County';
          frag.appendChild(opt);
        });
        sel.appendChild(frag);
      }

      function applyBenchmarkFailureState() {
        benchmarkLoadFailed = true;
        activeLayer = 'cost';
        syncLayerButtons();
        renderLegend('cost');
        var msgHtml = 'Interactive 58-county benchmark JSON could not load. Reload the page to inspect individual counties, or <a href="#archetype-table-section">scroll to the county comparison table &darr;</a>.';
        ['data-status-banner', 'stage-status-banner'].forEach(function (id) {
          var el = document.getElementById(id);
          if (el) {
            el.innerHTML = msgHtml;
            el.classList.remove('hidden');
          }
        });
        var topSel = document.getElementById('topCountySelect');
        if (topSel) topSel.disabled = true;
        document.querySelectorAll('.metric-pill-btn').forEach(function (btn) {
          btn.disabled = true;
        });
        document.querySelectorAll('#ca-counties path[data-county]').forEach(function (p) {
          p.removeAttribute('tabindex');
          p.removeAttribute('role');
          p.removeAttribute('aria-pressed');
          p.style.cursor = 'default';
        });
      }

      function reconcileBenchmarkCosts(dataObj) {
        if (!dataObj || !dataObj.counties) return;
        var stateWage = 1772;
        Object.keys(dataObj.counties).forEach(function (k) {
          var row = dataObj.counties[k];
          var base;
          if (k === 'San Francisco' || k === 'San Mateo') base = 64000;
          else if (k === 'Santa Clara') base = 59000;
          else base = Math.max(48000, Math.round((54000 * (0.65 + 0.35 * (row.allind_weekly_wage_2024 / stateWage))) / 100) * 100);
          var benefits = Math.round(0.35 * base);
          var supervision = Math.round(19000 * (base / 59000));
          var loaded = Math.round((base + benefits + supervision + 4000) * 1.10);
          row.chw_base_salary = base;
          row.chw_hourly_wage = Number((base / 2080).toFixed(2));
          row.chw_loaded_cost = loaded;
          row.chw_ongoing_cost = loaded - 2350;
          row.chw_promotora_cost = loaded - 5250;
        });
      }

      function loadData() {
        Promise.all([
          fetch('/data/chw_county_benchmarks_2024.json').then(function (r) {
            if (!r.ok) throw new Error('HTTP ' + r.status);
            return r.json();
          }),
          fetch('/data/california_counties.json').then(function (r) {
            if (!r.ok) return null;
            return r.json();
          }).catch(function () { return null; })
        ]).then(function (results) {
          chwBenchmarks = results[0];
          reconcileBenchmarkCosts(chwBenchmarks);
          censusPop = results[1];
          if (censusPop) {
            totalStateCensusPop = Object.keys(censusPop).reduce(function (sum, k) {
              return sum + (censusPop[k].population || 0);
            }, 0);
          }
          populateCountyDropdowns();
          activateStep(1, false, false);
        }).catch(function () {
          applyBenchmarkFailureState();
        });
      }

      document.addEventListener('DOMContentLoaded', function () {
        syncResponsiveScenePlacement();
        initInteractions();
        loadData();
        if (window.location.hash) openAncestorDetailsAndFocus(window.location.hash);
      });
      window.addEventListener('hashchange', function () {
        openAncestorDetailsAndFocus(window.location.hash);
      });
    })();
  </script>
</body>
</html>
`;

const reconciliationArchive = `
        <div class="appendix-reconciliation" aria-label="Scenario component breakdown">
          <h3 class="appendix-subheading">Formula &amp; Scenario Component Notes</h3>
          <p><strong>1. Base salary &amp; direct subtotal (statewide &amp; 58 counties)</strong> Base salaries scale an assumed $54,000 statewide base via round(54,000 &times; (0.65 + 0.35 &times; (county BLS weekly wage / $1,772)), -2) with a $48,000 minimum across 36 lower-wage counties and regional caps ($59,000 Santa Clara; $64,000 San Francisco/San Mateo). Each county's direct subtotal sums base salary, 35% fringe benefits (round(0.35 &times; base)), salary-scaled supervision (round($19,000 &times; base / $59,000)), and $4,000 fixed training/equipment ($54,000 + $18,900 + $17,390 + $4,000 = $94,290 statewide).</p>
          <p><strong>2. Shared 10% overhead &amp; exact county totals ($0 residual)</strong> Adding 10% shared overhead on the full direct subtotal (round(direct subtotal &times; 1.10)) yields $94,290 plus $9,429 = $103,719 statewide. The 36-county minimum totals $48,000 + $16,800 + $15,458 + $4,000 = $84,258 &times; 1.10 = $92,684. Santa Clara totals $59,000 + $20,650 + $19,000 + $4,000 = $102,650 &times; 1.10 = $112,915, and San Francisco and San Mateo total $64,000 + $22,400 + $20,610 + $4,000 = $111,010 &times; 1.10 = $122,111 ($0 residual across all 59 entries).</p>
          <p><strong>3. Scenario operating cost bases (Scenarios 1 to 4)</strong> Scenarios 1 and 2 evaluate full loaded role cost including onboarding ($103,719 statewide). Scenario 3 evaluates Year 2+ ongoing clinic cost subtracting $2,350 Year-1 onboarding ($101,369 statewide). Scenario 4 evaluates ongoing post-onboarding outreach cost subtracting an additional $2,900 clinical Electronic Health Record (EHR) overhead ($98,469 statewide).</p>
          <p><strong>4. Plan Claim Offset Balance (Bar 3 Minus Bar 1; excludes Bar 2 fee transfers)</strong> Visit claims are payer-to-provider transfers, so adding them to plan claim savings or hospital offsets would double-count payer outflows. Hiring Agency Fee-Only Gap (Bar 1 Minus Bar 2) is reported separately using DHCS CPT 98960 ($26.66 per 30-minute 1-on-1 visit; group codes CPT 98961 and 98962 pay $12.66 and $9.46 per member).</p>
          <p><strong>5. Scenario 1 components (3. Health Plan Claim Savings*)</strong> Modeled to avoid 26.98 Emergency Department (ED) visits ($16,190 at $600), 11.55 non-readmission stays ($80,850 at $7,000), plus $9,966 net 30-day return-stay residual = $107,006.</p>
          <p><strong>6. Scenario 2 components (Capitated / Risk-Bearing Hospital Bed Costs)</strong> $56,664.30 + $213,675.00 + $20,831.70 = $291,171. The $9,966 plan and $20,831.70 hospital net 30-day return-stay residuals reflect gross avoided 30-day readmissions minus scheduled post-discharge outpatient follow-up visits in the CAPHE four-model case study specification.</p>
          <p><strong>7. Scenario 3 components (Scheduled Primary-Care Clinic Visits, 75 patients with chronic conditions)</strong> $48,510.00 + $145,687.50 - $11,864.50 = $182,333.</p>
          <p><strong>8. Scenario 4 two-year discounting (Neighborhood Promotora Outreach)</strong> Ongoing two-year cost ($98,469 &times; 1.913470 = $188,417) minus hospital bed and societal offsets ($34,900 &times; 1.913470 = $66,780) leaves $121,637 net outlay, or $14,870 per +8.18 illustrative QALYs ($20,554/QALY using the $10,600/yr direct Medi-Cal medical offset, or $20,283 over two years). Per-adult gain is 0.054534 unrounded (0.0545 rounded) discounted at 3%/yr (+3.00, +4.09, and +8.18 QALYs for 55, 75, and 150 adults). Alpine and Sierra are withheld under HCAI &lt;11 small-cell suppression (accounting for the 6-stay difference between 279,905 statewide and the 279,899 county sum).</p>
        </div>`;
html = html.replace(/(<section[^>]*id="reference-appendix"[\s\S]*?)(<\/div>\s*<\/section>)/i, (m, head, tail) => head + reconciliationArchive + tail);

function wrapSectionAccordion(id) {
  const re = new RegExp(`(<section[^>]*id="${id}"[^>]*>\\s*<div class="container">)([\\s\\S]*?)(<\\/div>\\s*<\\/section>)`, 'i');
  html = html.replace(re, (m, open, inner, close) => {
    const h2Match = inner.match(/<h2[^>]*>[\s\S]*?<\/h2>/i);
    if (!h2Match) throw new Error(`missing h2 in #${id}`);
    const h2 = h2Match[0].replace(/^<h2\b/, '<h2 class="accordion-h2"');
    const body = inner.replace(h2Match[0], '');
    return `${open}<details class="section-accordion"><summary class="section-accordion-summary">${h2}</summary><div class="section-accordion-body">${body}</div></details>${close}`;
  });
}

wrapSectionAccordion('reference-appendix');
wrapSectionAccordion('archetype-table-section');
wrapSectionAccordion('faq');
wrapSectionAccordion('sources-endnotes');

const rulesRe = /(<section[^>]*id="medi-cal-rules-section"[^>]*>\s*<div class="container">)([\s\S]*?)(<\/div>\s*<\/section>)/i;
html = html.replace(rulesRe, (m, open, inner, close) => {
  const h2Match = inner.match(/<h2[^>]*>[\s\S]*?<\/h2>/i);
  if (!h2Match) throw new Error('missing h2 in #medi-cal-rules-section');
  const h2 = h2Match[0].replace(/^<h2\b/, '<h2 class="accordion-h2"');
  let body = inner.replace(h2Match[0], '');
  const techStart = body.indexOf('<details class="tech-details"');
  if (techStart < 0) throw new Error('missing policy tech details');
  const techEnd = body.indexOf('</details>', techStart) + '</details>'.length;
  const tech = body.slice(techStart, techEnd);
  body = body.slice(0, techStart) + body.slice(techEnd);
  return `${open}<details class="section-accordion"><summary class="section-accordion-summary">${h2}</summary><div class="section-accordion-body">${body}</div></details>${tech}${close}`;
});

// Deterministic Build-Time Gates: Story-Map Diet word budgets, reading grade, SVG density, zero nesting, zero metaphors.
function stripTagsSimple(s) {
  return s
    .replace(/<sup[\s\S]*?<\/sup>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&middot;/gi, '.')
    .replace(/&amp;/gi, 'and')
    .replace(/\s+/g, ' ')
    .trim();
}

function countHtmlWords(s) {
  return s
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/gi, 'and')
    .replace(/&middot;/gi, ' ')
    .split(/\s+/)
    .filter(Boolean).length;
}

const h1Text = stripTagsSimple(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)[1]);
const subText = stripTagsSimple(html.match(/<p class="story-subtitle">([\s\S]*?)<\/p>/i)[1]);
if (h1Text !== 'Medi-Cal Per-Visit Reimbursement Cannot Sustain Full-Time Community Health Worker Roles') {
  throw new Error('Unexpected H1: ' + h1Text);
}
if (subText !== "Comparing local living-wage costs, unpaid daily care work, and preventable hospital stays across California's 58 counties.") {
  throw new Error('Unexpected subtitle: ' + subText);
}

// Enforce Post-Period Endnote Placement Standard everywhere in HTML
if (/<\/sup>\s*[.,;:]/i.test(html)) {
  throw new Error('Enumerated superscript endnotes must always follow closing punctuation, never precede [.,;:]');
}
for (const supMatch of html.matchAll(/(.{1,3})<sup\b[^>]*>\s*<a\s+href="#endnote-/gi)) {
  if (!supMatch[1].endsWith('.')) {
    throw new Error(`Enumerated endnote must follow a sentence-ending period, found preceding chars: "${supMatch[1]}"`);
  }
}

const storybookWordCount = countHtmlWords(html.match(/<section[^>]*id="storybook-section"[\s\S]*?<\/section>/i)[0]);
const roleWordCount = countHtmlWords(html.match(/<section[^>]*id="role-infographic-section"[\s\S]*?<\/section>/i)[0]);
if (storybookWordCount > 800) throw new Error(`#storybook-section has ${storybookWordCount} HTML words (max 800)`);
if (roleWordCount > 220) throw new Error(`#role-infographic-section has ${roleWordCount} HTML words (max 220)`);

const answerBlockText = stripTagsSimple(html.match(/<p class="answer-block">([\s\S]*?)<\/p>/i)[1]);
const answerBlockFk = computeFk(answerBlockText);
if (answerBlockFk.fk > 8.0) {
  throw new Error(`.answer-block FK grade ${answerBlockFk.fk.toFixed(2)} exceeds Grade 8.0 ceiling (ASL=${answerBlockFk.asl.toFixed(1)})`);
}

for (let s = 1; s <= 5; s++) {
  const art = html.match(new RegExp(`<article[^>]*id="step-${s}"[\\s\\S]*?<\\/article>`, 'i'))[0];
  const h3 = stripTagsSimple(art.match(/<h3[^>]*>([\s\S]*?)<\/h3>/i)[1]);
  const causalP = stripTagsSimple(art.match(/<p>([\s\S]*?)<\/p>/i)[1]);
  const cue = stripTagsSimple(art.match(/<p class="visual-cue">([\s\S]*?)<\/p>/i)[1]);
  const fkH3 = computeFk(h3).fk;
  const fkCausal = computeFk(causalP).fk;
  const causalWords = causalP.split(/\s+/).filter(Boolean).length;
  const cueWords = cue.split(/\s+/).filter(Boolean).length;
  if (fkH3 > 6.5) throw new Error(`Page ${s} H3 FK > 6.5: ${fkH3.toFixed(2)} ("${h3}")`);
  if (fkCausal > 6.5) throw new Error(`Page ${s} causal FK > 6.5: ${fkCausal.toFixed(2)} ("${causalP}")`);
  if (causalWords > 42) throw new Error(`Page ${s} causal prose whitespace words > 42: ${causalWords}`);
  if (!/^On the (?:chart|map):/.test(cue)) throw new Error(`Page ${s} visual cue must start with "On the chart:" or "On the map:"`);
  if (cueWords > 28) throw new Error(`Page ${s} visual cue whitespace words > 28: ${cueWords}`);
}

let detailsDepth = 0;
for (const m of html.matchAll(/<\/?details\b[^>]*>/gi)) {
  detailsDepth += /^<details\b/i.test(m[0]) ? 1 : -1;
  if (detailsDepth < 0) throw new Error('Unbalanced closing </details>');
  if (detailsDepth > 1) throw new Error('Nested <details> elements are forbidden');
}
if (detailsDepth !== 0) throw new Error('Unclosed <details> element');

const auditSrc = fs.readFileSync(path.join(REPO, 'scripts/audit_anti_cheat.js'), 'utf8');
const metaphorRe = eval(auditSrc.match(/const METAPHOR_BAN_RE = (\/.*\/gi);/)[1]);
const proseForMetaphorCheck = stripTagsSimple(
  html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
);
const metaphorHits = [...proseForMetaphorCheck.matchAll(metaphorRe)].map(m => m[0]);
if (metaphorHits.length) throw new Error('Banned metaphors: ' + metaphorHits.join(', '));

for (const svgId of ['role-continuum-svg', 'scene-gap-svg', 'scene-rules-svg', 'ca-map-svg', 'scene-incidence-svg', 'scene-horizons-svg']) {
  const svgBlock = html.match(new RegExp(`<svg[^>]*id="${svgId}"[\\s\\S]*?<\\/svg>`, 'i'))[0];
  const textNodes = [...svgBlock.matchAll(/<text\b[^>]*>([\s\S]*?)<\/text>/gi)].map(m => stripTagsSimple(m[1]));
  let totalWords = 0;
  for (const t of textNodes) {
    const wc = t.split(/\s+/).filter(Boolean).length;
    if (wc > 6) throw new Error(`SVG #${svgId} has <text> > 6 words (${wc}): "${t}"`);
    totalWords += wc;
  }
  if (totalWords > 35) throw new Error(`SVG #${svgId} exceeds 35 total words: ${totalWords}`);
}

fs.writeFileSync(OUT_PATH, html, 'utf8');
console.log('Generated 5-tab Storybook CHW County Story:', OUT_PATH, '(' + html.length + ' bytes)');
