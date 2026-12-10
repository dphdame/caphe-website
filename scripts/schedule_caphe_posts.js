#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');

const SCHEDULED_POSTS = [
  {
    id: 2001,
    num: 1,
    slug: 'medicaid-expansion',
    topic: 'Program Cost & Impact Model · Medi-Cal & Claims',
    title: 'In the Model, Most Medi-Cal Renewal Losses Come From Unreturned Mail Forms Over Work Rules',
    scheduledDate: '2026-12-07',
    scheduledTime: '07:00 PST',
    scheduledLabel: 'Mon, Dec 7, 2026 · 7:00 AM PST',
    url: 'https://www.caphegroup.org/case-studies/medicaid-expansion',
    tetsUrl: '',
    text: `In 2027, federal H.R. 1 rules make 120,239 county Medi-Cal adults prove work or an exemption every six months. Members get paper mail forms when state wage files do not confirm status.

In our six-month county renewal model, Census shares show 88.5% work or hold an exemption. Still, if half of mail forms go unreturned, 27,076 adults lose care per cycle. Over half of those losses, 52.5% (14,219 adults), are qualifying members who missed the form. Caregivers, students, and disabled adults make up 6,831 form losses, and gig workers add 3,319.

Pre-filling clinic and school exemptions plus checking six-month gig hours prevents 71.4% (10,150) of missed-form losses.

Read the full case study:
https://www.caphegroup.org/case-studies/medicaid-expansion`,
    blueskyText: `In our 6-month Medi-Cal model for 120,239 county adults, 27,076 lose care per cycle. An estimated 52.5% (14,219 adults) still qualify and missed mail forms. Pre-filling exemptions and gig checks stop 71.4% of form losses.\nhttps://www.caphegroup.org/case-studies/medicaid-expansion`
  },
  {
    id: 2002,
    num: 2,
    slug: 'before-after-trap',
    topic: 'Evidence Guide · Medi-Cal & Claims',
    title: 'Two-Year Telehealth Counts Include Earlier Increases in Clinic Use Over Time',
    scheduledDate: '2026-12-09',
    scheduledTime: '07:00 PST',
    scheduledLabel: 'Wed, Dec 9, 2026 · 7:00 AM PST',
    url: 'https://www.caphegroup.org/case-studies/before-after-trap',
    tetsUrl: 'https://tooearlytosay.com/research/methodology/medicaid-data-landscape/',
    text: `Does subtracting 2019 Medicaid biller counts from 2023 counts show the effect of telehealth pay rules? Clinics were already adding active billers each year before 2020.

Comparing 84 months of federal Medicaid claims shows how prior growth shapes two-year counts. Monthly telehealth billers grew from 91,399 in 2019 to 113,638 in 2023 (+24.33%), after adding +6,977 billers per year (+8.26%) before 2020. Extending that one-year gain projects 119,307 billers in 2023. The recorded 113,638 is 5,669 below that projection, while other Medicaid codes grew +18.71%.

Reviewers can check 24+ pre-policy months beside other care codes. That check leaves a +5.62 point gap in 2023 instead of counting routine growth.

Read the full case study:
Case Study: https://www.caphegroup.org/case-studies/before-after-trap
Companion Analysis: https://tooearlytosay.com/research/methodology/medicaid-data-landscape/`,
    blueskyText: `Medicaid telehealth billers grew +24.33% from 2019 to 2023. Yet clinics already added +6,977 billers/yr before 2020, and other codes grew +18.71%. Checking 84 months of claims leaves a +5.62 pp gap.\nhttps://www.caphegroup.org/case-studies/before-after-trap`
  },
  {
    id: 2003,
    num: 3,
    slug: 'measurement-error-claims',
    topic: 'Evidence Guide · Medi-Cal & Claims',
    title: 'Matching Paid Medicaid Claims With Federal and State Ban Lists Finds Providers One List Leaves Out',
    scheduledDate: '2026-12-14',
    scheduledTime: '07:00 PST',
    scheduledLabel: 'Mon, Dec 14, 2026 · 7:00 AM PST',
    url: 'https://www.caphegroup.org/case-studies/measurement-error-claims',
    tetsUrl: 'https://tooearlytosay.com/research/methodology/medicaid-fraud-labels/',
    text: `Can one clinic list or federal ban check show who bills Medicaid and block suspended providers? Federal and state ban lists do not update each other, and formal bans post years late.

Matching 2018-2024 paid Medicaid claims across 488,032 billers with both lists shows what one check misses. Of 648 matched banned or suspended billers, 199 (30.7%) appear on California's list with zero federal OIG match. Meanwhile, 95 billers banned for fraud in 2025+ billed a median $9,694.90 per month (vs. $3,820.94 peers). Over nine in ten (90.5%) stopped billing before 2024, with a 50.0-month median wait before bans posted.

Plans can match monthly paid claims to both lists and re-check past bills as late bans post.

Read the full case study:
Case Study: https://www.caphegroup.org/case-studies/measurement-error-claims
Companion Analysis: https://tooearlytosay.com/research/methodology/medicaid-fraud-labels/`,
    blueskyText: `Across 488,032 Medicaid billers, 199 of 648 banned or suspended billers (30.7%) appear only on CA's list. Fraud bans in 2025+ posted a median 50.0 months after final claims. Match monthly bills to both lists.\nhttps://www.caphegroup.org/case-studies/measurement-error-claims`
  },
  {
    id: 2004,
    num: 4,
    slug: 'collider-bias',
    topic: 'Evidence Guide · Medi-Cal & Claims',
    title: 'Testing Fraud Checks Only on Current Billers Leaves Out Banned Providers Who Stopped Early',
    scheduledDate: '2026-12-16',
    scheduledTime: '07:00 PST',
    scheduledLabel: 'Wed, Dec 16, 2026 · 7:00 AM PST',
    url: 'https://www.caphegroup.org/case-studies/collider-bias',
    tetsUrl: 'https://tooearlytosay.com/research/methodology/medicaid-fraud-classifier/',
    text: `What happens when audit teams test Medicaid fraud models only on current billers or 1-in-5 samples? Both choices change what ranking scores and alert rates mean for review staff.

Comparing all 487,479 Medicaid billers with 55,018 active 2024 billers shows why stop dates matter. The model scores 0.724 on the full list (0.653 reweighted). It drops to 0.442 on 2024 billers because 90.5% of the 95 later-banned billers stopped early. Adjusting the 1-in-5 sample's 0.922% top-1% alert rate to the 0.0195% full-list rate gives 0.186% (9 bans in 4,844 alerts, 9.53x chance).

Audit teams can adjust sample alert rates to the full list first and show full-list and active scores side by side.

Read the full case study:
Case Study: https://www.caphegroup.org/case-studies/collider-bias
Companion Analysis: https://tooearlytosay.com/research/methodology/medicaid-fraud-classifier/`,
    blueskyText: `Across 487,479 Medicaid billers, 90.5% of later-banned billers stopped before 2024. Active-only test scores drop from 0.724 to 0.442. Adjusting a 1-in-5 sample alert rate to the 0.0195% full-list rate gives 0.186%.\nhttps://www.caphegroup.org/case-studies/collider-bias`
  },
  {
    id: 2005,
    num: 5,
    slug: 'p-hacking-multiple-testing',
    topic: 'California Data Brief · Medi-Cal & Claims',
    title: 'Minimum Group Sizes and Net Member Losses Help Counties Set Medi-Cal Call Lists',
    scheduledDate: '2027-01-04',
    scheduledTime: '07:00 PST',
    scheduledLabel: 'Mon, Jan 4, 2027 · 7:00 AM PST',
    url: 'https://www.caphegroup.org/case-studies/p-hacking-multiple-testing',
    tetsUrl: '',
    text: `How should county Medi-Cal teams rank 62 age, aid, and language groups when building call lists? Sorting by percent drop alone puts tiny groups ahead of thousands of lost members.

Santa Clara DHCS records from June 2025 to June 2026 show -60,292 net losses (472,014 to 411,722, or -12.77%). A 47-person Samoan group ranked first by percent (-34.04%, -16 people), ahead of French (-25.00%, -14). Meanwhile, Spanish speakers ranked 11th by percent (-18.00%). Yet they made up 41.27% of all county net losses (-24,880 members, -7,230 past the county rate).

Counties can set a 100-member minimum and refer smaller groups to partners. Call teams then rank 100+ groups by losses past the county rate.

Read the full case study:
https://www.caphegroup.org/case-studies/p-hacking-multiple-testing`,
    blueskyText: `In Santa Clara Medi-Cal records (-60,292 net change, -12.77%), percent sorting puts a 47-person group first (-16). Spanish speakers make up 41.27% of losses (-24,880). A 100-member rule focuses call lists.\nhttps://www.caphegroup.org/case-studies/p-hacking-multiple-testing`
  },
  {
    id: 2006,
    num: 6,
    slug: 'study-design-ladder',
    topic: 'Evidence Guide · Medi-Cal & Claims',
    title: 'Planning Outreach, Costing State Laws, and Checking Budgets Each Need a Matched Study Method',
    scheduledDate: '2027-01-06',
    scheduledTime: '07:00 PST',
    scheduledLabel: 'Wed, Jan 6, 2027 · 7:00 AM PST',
    url: 'https://www.caphegroup.org/case-studies/study-design-ladder',
    tetsUrl: '',
    text: `Can one study method answer outreach staffing, state law costs, county budget links, and call tests? Agencies cannot randomize a statewide law or 20 years of county budgets.

Comparing four California study methods shows what each one answers. Linking state Medi-Cal rolls (255,601 adults) with Census shares fixes a 40.2% survey undercount to find 120,239 work-rule adults. Baseline EDD forecasts separate normal claim growth (330,000) from +39,600 modeled leave claims. Pre-2020 county records link $10 per person to 2.38 fewer deaths per 100K per year (4.32 per 100K/yr across 13-yr changes, adj. p = 0.067). In an 82,695-member trial, live calls add +8% to +11% renewals.

Agencies can match linked rolls to staffing, forecasts to laws, and trials to outreach.

Read the full case study:
https://www.caphegroup.org/case-studies/study-design-ladder`,
    blueskyText: `Each health budget question needs a matched method. Linked Medi-Cal rolls fix a 40.2% survey undercount, and EDD forecasts price +39,600 modeled leave claims. In an 82,695-member trial, live calls add +8% to +11% renewals.\nhttps://www.caphegroup.org/case-studies/study-design-ladder`
  },
  {
    id: 2007,
    num: 7,
    slug: 'chw-health-outcomes',
    topic: 'Program Cost & Impact Model · Community Health Workers',
    title: 'Fixed Medi-Cal Visit Fees Pay Less Than One Tenth of County Care Worker Costs',
    scheduledDate: '2027-01-11',
    scheduledTime: '07:00 PST',
    scheduledLabel: 'Mon, Jan 11, 2027 · 7:00 AM PST',
    url: 'https://www.caphegroup.org/case-studies/chw-health-outcomes',
    tetsUrl: 'https://tooearlytosay.com/research/health-policy/chw-spatial-financing-medi-cal/',
    text: `Can fixed Medi-Cal visit fees cover the full cost of county Community Health Workers? Medi-Cal pays $26.66 per 30-minute 1-on-1 visit ($12.66 or $9.46 per member in groups), while modeled county worker costs run $92,684 to $122,111 across 58 counties.

Suppose one worker ($103,719 statewide cost) serves 55 high-need patients and matches trial drops in hospital stays. In our staffing model, visit fees cover 5.5% to 8.2% of pay ($5,679 to $8,531). Meanwhile, Year-1 hospital savings reach $107,006 in plan claims or $291,171 in bed costs. On a separate row, two-year health gains add +3.00 QALYs (+8.18 QALYs for 150-adult outreach at $7,771 per QALY).

Hospital savings go to plans and hospitals, not the hiring clinic. Counties can pair plan contracts with outreach grants.

Read the full case study:
Case Study: https://www.caphegroup.org/case-studies/chw-health-outcomes
Companion Analysis: https://tooearlytosay.com/research/health-policy/chw-spatial-financing-medi-cal/`,
    blueskyText: `Suppose one care worker ($103,719 cost) serves 55 high-need patients. Fixed $26.66 Medi-Cal fees cover 5.5% to 8.2% of pay. Modeled Year-1 hospital savings reach $107,006 for plans ($291,171 bed cost).\nhttps://www.caphegroup.org/case-studies/chw-health-outcomes`
  },
  {
    id: 2008,
    num: 8,
    slug: 'budget-impact',
    topic: 'Evidence Guide · County Health Budgets',
    title: 'Programs With Large Long-Term Health Gains Still Need Plans for Yearly Cash and Reserves',
    scheduledDate: '2027-01-13',
    scheduledTime: '07:00 PST',
    scheduledLabel: 'Wed, Jan 13, 2027 · 7:00 AM PST',
    url: 'https://www.caphegroup.org/case-studies/budget-impact',
    tetsUrl: 'https://tooearlytosay.com/research/health-policy/public-health-spending-regime-shifts/',
    text: `Why do programs with large multi-year health gains still stall in Year-1 budget talks? Long-term health value does not put cash into this year's agency account.

Comparing multi-year value with Year-1 cash and reserve limits shows why finance teams need both tables. Pre-2020 county links equal 32:1 yearly and 59:1 across 13-yr changes (adj. p = 0.067) as non-cash value only if spending caused fewer deaths. Yet $10 per person takes $395.4M in Year-1 cash. A modeled 12-week leave plan adds $422.0M net pay yet takes $623.7M in 2026 cash, putting SDI reserves at 10.8% ($1.96B) vs. EDD's 25% ($4.38B) operational reserve goal before reaching 30.4% ($6.37B) by 2030.

Budget teams can check multi-year value beside Year-1 cash and reserve plans.

Read the full case study:
Case Study: https://www.caphegroup.org/case-studies/budget-impact
Companion Analysis: https://tooearlytosay.com/research/health-policy/public-health-spending-regime-shifts/`,
    blueskyText: `Long-term health value does not pay Year-1 bills. A modeled 12-week leave plan adds $422.0M net pay yet takes $623.7M in 2026 cash. That puts SDI reserves at 10.8% ($1.96B) vs. EDD's 25% ($4.38B) operational reserve goal.\nhttps://www.caphegroup.org/case-studies/budget-impact`
  },
  {
    id: 2009,
    num: 9,
    slug: 'cost-effectiveness-ratio',
    topic: 'Program Cost & Impact Model · Community Health Workers',
    title: 'Five-Year Contracts Divide First-Year Care Team Setup Costs Across Five Years of Care',
    scheduledDate: '2027-01-18',
    scheduledTime: '07:00 PST',
    scheduledLabel: 'Mon, Jan 18, 2027 · 7:00 AM PST',
    url: 'https://www.caphegroup.org/case-studies/cost-effectiveness-ratio',
    tetsUrl: 'https://tooearlytosay.com/research/health-policy/chw-spatial-financing-medi-cal/',
    text: `Why does a one-year pilot review make new care teams look costly per healthy year gained? Charging all hiring, training, and IT setup to Year 1 puts five-year setup on one year of care.

Suppose a 10-worker care team serves 750 clients per year. It spends $1,930,000 in Year 1 (with $325,000 setup) and $1,405,000 per year in Years 2 to 5, adding 40.04 QALYs per year (200.20 QALYs over five years). Gross cost drops from $48,202 per QALY in Year 1 to $35,090 in Years 2 to 5. That averages $37,712 per QALY with setup ($36,089 direct) and +$12.47M net value at $100K per QALY.

Counties can write 3-to-5-year contracts and list hospital savings separately.

Read the full case study:
Case Study: https://www.caphegroup.org/case-studies/cost-effectiveness-ratio
Companion Analysis: https://tooearlytosay.com/research/health-policy/chw-spatial-financing-medi-cal/`,
    blueskyText: `Suppose a 10-worker care team serves 750 clients/yr (+40.04 QALYs/yr). Charging setup to Year 1 puts cost at $48,202/QALY. A 5-year contract averages $37,712/QALY ($36,089 direct) over 200.20 QALYs.\nhttps://www.caphegroup.org/case-studies/cost-effectiveness-ratio`
  },
  {
    id: 2010,
    num: 10,
    slug: 'measuring-health-common-unit',
    topic: 'Program Cost & Impact Model · Community Health Workers',
    title: 'Distinct Healthy-Year and Death-Risk Units Help Counties Compare Care and Prevention',
    scheduledDate: '2027-01-20',
    scheduledTime: '07:00 PST',
    scheduledLabel: 'Wed, Jan 20, 2027 · 7:00 AM PST',
    url: 'https://www.caphegroup.org/case-studies/measuring-health-common-unit',
    tetsUrl: 'https://tooearlytosay.com/research/health-policy/chw-spatial-financing-medi-cal/',
    text: `How can county budgets compare diabetes clinics, mental health teams, and county death links fairly? Judging care by single lab tests leaves out mood and social support.

Suppose care workers serve 750 clients per year across chronic (375), mental (225), and social needs (150), with one group per client. In our two-year model, gains reach 40.04 QALYs per year ($4,004,083 at $100K per QALY). Mental and social care provide 54.5% of that gain (21.83 QALYs, or $2,183,037). In a separate unit never added to QALYs, pre-2020 county links equal 32:1 yearly and 59:1 across 13-yr changes (adj. p = 0.067) only if spending caused fewer deaths.

Counties can set one group per client and keep QALYs, death-risk values, and hospital cash apart.

Read the full case study:
Case Study: https://www.caphegroup.org/case-studies/measuring-health-common-unit
Companion Analysis: https://tooearlytosay.com/research/health-policy/chw-spatial-financing-medi-cal/`,
    blueskyText: `Suppose care workers serve 750 clients per year across chronic, mental, and social care. Modeled gains reach 40.04 QALYs ($4.00M at $100K/QALY), with 54.5% mental and social. Keep QALYs apart from VSL and cash.\nhttps://www.caphegroup.org/case-studies/measuring-health-common-unit`
  },
  {
    id: 2011,
    num: 11,
    slug: 'classifying-causal-mechanisms',
    topic: 'Evidence Guide · Community Health Workers',
    title: 'Controlling for Post-Start Clinic Visits Subtracts the Care Step That Reduces Hospital Stays',
    scheduledDate: '2027-01-25',
    scheduledTime: '07:00 PST',
    scheduledLabel: 'Mon, Jan 25, 2027 · 7:00 AM PST',
    url: 'https://www.caphegroup.org/case-studies/classifying-causal-mechanisms',
    tetsUrl: '',
    text: `What happens when a health model adjusts for every column at once without checking timing? Controlling for care steps after start subtracts the service that reduces hospital stays.

Comparing four health datasets shows how timing sets each factor's role. In care worker trials, clinic visits rose from 57.1% to 71.7% (1.90 odds ratio) with 30% fewer hospital stays. By contrast, pre-start poverty accounts for 62.2% of Santa Clara food-score gaps across 408 tracts. Adjusting for poverty moves store miles from -0.578 to -0.017 (p = 0.827). Meanwhile, testing fraud checks only on 55,018 active 2024 billers drops 86 of 95 later bans.

Reviewers can check timing first, adjust for pre-start poverty, and keep post-start visits out of total-effect tests.

Read the full case study:
https://www.caphegroup.org/case-studies/classifying-causal-mechanisms`,
    blueskyText: `In care worker trials, clinic visits rose from 57.1% to 71.7% with 30% fewer stays. Adjusting for post-start visits subtracts a care step. Pre-start tract poverty explains 62.2% of score differences.\nhttps://www.caphegroup.org/case-studies/classifying-causal-mechanisms`
  },
  {
    id: 2012,
    num: 12,
    slug: 'food-affordability-tradeoffs',
    topic: 'California Data Brief · Food & Cost of Living',
    title: 'Subtracting Local Rent From Pay Shows High Food Costs Above Poverty Limits',
    scheduledDate: '2027-01-27',
    scheduledTime: '07:00 PST',
    scheduledLabel: 'Wed, Jan 27, 2027 · 7:00 AM PST',
    url: 'https://www.caphegroup.org/case-studies/food-affordability-tradeoffs',
    tetsUrl: 'https://tooearlytosay.com/research/food-security/working-poor-silicon-valley/',
    text: `Why do pre-rent poverty rules miss working families with high food costs in coastal counties? CalFresh checks whether most working-age homes earn at or below 200% of poverty before rent counts.

California Census records show how area estimates (median all-home pay minus median renter rent) shift food shares. In Marin's Canal tract, $5,507 monthly pay is 220% FPL, above the 200% limit. Subtracting $2,318 median rent (42.1%) leaves $3,189. Against that sum, a $973 food plan rises from 17.7% to 30.5%. Post-rent food shares reach 46.4% in Central Fresno ($3,103 pay, $1,007 rent) vs. 17.9% in Nevada County (12.43-mile max trip) and 9.3% in Santa Clara.

High-rent clinics can add produce vouchers above 200% FPL, while rural counties fund EBT delivery.

Read the full case study:
Case Study: https://www.caphegroup.org/case-studies/food-affordability-tradeoffs
Companion Analysis: https://tooearlytosay.com/research/food-security/working-poor-silicon-valley/`,
    blueskyText: `In Marin's Canal tract, $5,507 median pay sits at 220% FPL. Using area medians, a $973 food plan is 17.7% before rent and 30.5% of estimated pay after $2,318 rent (46.4% in Central Fresno).\nhttps://www.caphegroup.org/case-studies/food-affordability-tradeoffs`
  },
  {
    id: 2013,
    num: 13,
    slug: 'food-insecurity-diabetes',
    topic: 'California Data Brief · Food & Cost of Living',
    title: 'High Rent and Local Poverty Explain Food Need and Diabetes Rates Better Than Store Miles',
    scheduledDate: '2027-02-01',
    scheduledTime: '07:00 PST',
    scheduledLabel: 'Mon, Feb 1, 2027 · 7:00 AM PST',
    url: 'https://www.caphegroup.org/case-studies/food-insecurity-diabetes',
    tetsUrl: 'https://tooearlytosay.com/research/food-security/extended-vulnerability-index/',
    text: `Do store miles or post-rent pay better explain local food need and adult diabetes rates? Pre-rent CalFresh limits omit coastal renters above 200% FPL, and store-mile maps miss poor city tracts.

California Census and health records show that poverty and rent track food need far closer than store miles. Across 9,033 state tracts, poverty models explain 62.2% of food-score gaps vs. 1.8% for store miles. In area estimates subtracting renter rent from all-home pay, a $973 monthly food plan rises from 17.7% to 30.5% in Marin's Canal tract ($5,507 pay, $2,318 rent). In West Fresno ($3,103 pay, $1,007 rent), it reaches 46.4%.

Clinics can check rent at visits for produce vouchers above 200% FPL. Counties can map tract poverty in cities and send vans to rural areas.

Read the full case study:
Case Study: https://www.caphegroup.org/case-studies/food-insecurity-diabetes
Companion Analysis: https://tooearlytosay.com/research/food-security/extended-vulnerability-index/`,
    blueskyText: `Across 9,033 CA tracts, poverty explains 62.2% of food gaps vs. 1.8% for store miles. Using area medians, a $973 food plan is 30.5% of estimated pay left after rent in Marin's Canal tract. It is 46.4% in West Fresno.\nhttps://www.caphegroup.org/case-studies/food-insecurity-diabetes`
  },
  {
    id: 2014,
    num: 14,
    slug: 'geographic-variables',
    topic: 'California Data Brief · Food & Cost of Living',
    title: "Tract Poverty Explains Most of Santa Clara's Food-Need Score Compared With Store Miles",
    scheduledDate: '2027-02-03',
    scheduledTime: '07:00 PST',
    scheduledLabel: 'Wed, Feb 3, 2027 · 7:00 AM PST',
    url: 'https://www.caphegroup.org/case-studies/geographic-variables',
    tetsUrl: 'https://tooearlytosay.com/research/food-security/food-desert-myth/',
    text: `What happens when urban counties map food aid using miles to the nearest grocer alone? Hillside zoning creates long drives in high-pay foothills while low-pay renters live near stores.

In a score model of California tract records across 408 Santa Clara tracts (514 SNAP stores, 0.573-mile mean trip), poverty accounts for 62.2% of food-need score gaps (+58.1 pp added). Store miles add +0.003 pp (p = 0.827). Of 27 tracts past 1.0 mile, 26 have under 20% poverty. Only 1 tract (1.218 miles, 3,252 people) meets both rules. By contrast, USDA rules cover 30 of 225 Fresno tracts (13.3%, up to 15.53 miles), and Nevada trips average 2.92 miles.

Suburbs can require 20%+ poverty for mobile vans and help with CalFresh sign-ups. Rural counties can fund EBT delivery.

Read the full case study:
Case Study: https://www.caphegroup.org/case-studies/geographic-variables
Companion Analysis: https://tooearlytosay.com/research/food-security/food-desert-myth/`,
    blueskyText: `Across 408 Santa Clara tracts, poverty explains 62.2% of score differences while store miles add +0.003 pp (p = 0.827). Of 27 tracts past 1 mile, 26 have <20% poverty. Fresno has 30 of 225 USDA low-access tracts.\nhttps://www.caphegroup.org/case-studies/geographic-variables`
  },
  {
    id: 2015,
    num: 15,
    slug: 'identical-data-opposite-policies',
    topic: 'California Data Brief · Food & Cost of Living',
    title: 'Fixed Medi-Cal Visit Fees Do Not Meet City Clinic Costs While Poor Inland Areas Lack Care',
    scheduledDate: '2027-02-08',
    scheduledTime: '07:00 PST',
    scheduledLabel: 'Mon, Feb 8, 2027 · 7:00 AM PST',
    url: 'https://www.caphegroup.org/case-studies/identical-data-opposite-policies',
    tetsUrl: 'https://tooearlytosay.com/research/health-policy/chw-spatial-financing-medi-cal/',
    text: `Why do city clinics and inland counties seek two Medi-Cal pay rules from one state fee schedule? One fixed visit fee meets high city rent and high inland poverty in opposite ways.

State and federal records show both pressures. On CMS clinic cost scores (55.6% wages, 29.7% rent, 14.7% services), San Francisco sits at 1.506 vs. 0.900 in Imperial. Hardship ranks put Imperial and Central Fresno at the 85th percentile ($3,103 pay, $1,007 rent) vs. the 15th in San Francisco. Separate MACPAC and 10-state studies find a 17.6% Medicaid billing loss and visit gains from 58.7% to 66.4% after fee increases.

State rules can adjust city fees for clinic costs and cut denials. Inland grants can fund doctor loans.

Read the full case study:
Case Study: https://www.caphegroup.org/case-studies/identical-data-opposite-policies
Companion Analysis: https://tooearlytosay.com/research/health-policy/chw-spatial-financing-medi-cal/`,
    blueskyText: `CMS clinic cost scores reach 1.506 in SF vs. 0.900 in Imperial. Yet hardship ranks put Imperial and Fresno at the 85th percentile vs. 15th in SF. Pair city cost rates with inland doctor loan grants.\nhttps://www.caphegroup.org/case-studies/identical-data-opposite-policies`
  },
  {
    id: 2016,
    num: 16,
    slug: 'threat-measurement-instrumentation',
    topic: 'California Data Brief · Food & Cost of Living',
    title: 'Changes in Data Counting Rules Change Food-Access Scores Even When Store Counts Stay the Same',
    scheduledDate: '2027-02-10',
    scheduledTime: '07:00 PST',
    scheduledLabel: 'Wed, Feb 10, 2027 · 7:00 AM PST',
    url: 'https://www.caphegroup.org/case-studies/threat-measurement-instrumentation',
    tetsUrl: 'https://tooearlytosay.com/research/methodology/ebt-verification-methodology/',
    text: `Why can county food-access scores shift sharply when zero grocery stores open or close? Map searches, health permits, SNAP store lists, and five-year surveys each count stores and homes in different ways.

Santa Clara records across 408 tracts show how counting rules move totals. Switching from 6,613 map food listings to 514 SNAP EBT stores moves mean distance from 0.29 to 0.573 miles. Still, 81.7% of top-need tracts stay in the highest fifth. Merging 1,220 duplicate counter rows across 8,555 permits (14.3%) leaves 7,335 sites and 755 grocers (724 confirmed) at 97.5% accuracy. Five-year 2020 Census counts also showed -4.94% while monthly state rolls rose 56% to 71%.

Counties can use confirmed SNAP EBT lists, merge permits by address, and pair Census maps with monthly state rolls.

Read the full case study:
Case Study: https://www.caphegroup.org/case-studies/threat-measurement-instrumentation
Companion Analysis: https://tooearlytosay.com/research/methodology/ebt-verification-methodology/`,
    blueskyText: `In Santa Clara, moving from 6,613 map listings to 514 SNAP EBT stores shifts mean distance from 0.29 to 0.573 miles with zero closures. Merging 1,220 counter rows finds 755 grocers at 97.5% check accuracy.\nhttps://www.caphegroup.org/case-studies/threat-measurement-instrumentation`
  },
  {
    id: 2017,
    num: 17,
    slug: 'reverse-causation-feedback',
    topic: 'California Data Brief · County Health Budgets',
    title: 'Combining Pandemic Aid With Routine County Health Budgets Mixes Relief Grants With Pre-2020 Links',
    scheduledDate: '2027-02-15',
    scheduledTime: '07:00 PST',
    scheduledLabel: 'Mon, Feb 15, 2027 · 7:00 AM PST',
    url: 'https://www.caphegroup.org/case-studies/reverse-causation-feedback',
    tetsUrl: 'https://tooearlytosay.com/research/health-policy/public-health-spending-regime-shifts/',
    text: `What happens when budget studies mix 2020-2023 COVID-19 grants with routine county health spending? Relief aid rose 64.2% where pandemic deaths rose most (+2.47 link), putting the 2003-2023 link near zero (-0.25).

In panel models of 943 pre-2020 county records across 57 counties, each $10 per person links with 2.38 fewer yearly deaths per 100K. Across 13-year changes, the link is 4.32 fewer deaths per 100K per year (adj. p = 0.067, above 0.05), beside 5.31 in a two-step check. At $13.6M per life, 32.4:1 and 58.8:1 show non-cash value only if spending caused fewer deaths.

Boards can test crisis grants apart from routine budgets. Reports can list 2.38 and 4.32 (adj. p = 0.067) as links and mark VSL ratios as if causal.

Read the full case study:
Case Study: https://www.caphegroup.org/case-studies/reverse-causation-feedback
Companion Analysis: https://tooearlytosay.com/research/health-policy/public-health-spending-regime-shifts/`,
    blueskyText: `Mixing 2020-2023 COVID aid (+64.2%) with pre-2020 budgets puts the 20-yr link near zero (-0.25). In 943 pre-2020 records, $10/person links to 2.38 fewer deaths/100K/yr (4.32/100K/yr on 13-yr changes, adj. p = 0.067).\nhttps://www.caphegroup.org/case-studies/reverse-causation-feedback`
  },
  {
    id: 2018,
    num: 18,
    slug: 'observational-to-experimental',
    topic: 'California Data Brief · County Health Budgets',
    title: 'Routine County Health Spending Links With Lower Death Rates Outside Pandemic Grant Years',
    scheduledDate: '2027-02-17',
    scheduledTime: '07:00 PST',
    scheduledLabel: 'Wed, Feb 17, 2027 · 7:00 AM PST',
    url: 'https://www.caphegroup.org/case-studies/observational-to-experimental',
    tetsUrl: 'https://tooearlytosay.com/research/health-policy/public-health-spending-regime-shifts/',
    text: `How can county boards check health spending links when counties cannot randomize yearly budgets? Mixing 2020-2023 outbreak grants (+2.47 link) with regular budgets puts the 2003-2023 link near zero (-0.25).

In panel models of 943 pre-COVID county records (2003-2019) across 57 health offices, regular budgets show steady links. Each $10 per person links to 2.38 fewer yearly deaths per 100K (-2.59 city, -2.42 smaller). Across 13-year changes, the link is 4.32 fewer deaths per 100K per year (adj. p = 0.067, above 0.05), with 5.31 in a two-step check (F = 111.20). At $13.6M VSL, 32.4:1 and 58.8:1 apply only if spending caused fewer deaths, not cash.

Boards can test crisis aid apart from regular budgets and mark VSL values as if causal.

Read the full case study:
Case Study: https://www.caphegroup.org/case-studies/observational-to-experimental
Companion Analysis: https://tooearlytosay.com/research/health-policy/public-health-spending-regime-shifts/`,
    blueskyText: `In 943 pre-2020 records across 57 CA counties, $10/person in routine budgets links to 2.38 fewer deaths/100K per year. On 13-yr changes, the link is 4.32/100K per year (adj. p = 0.067), apart from COVID aid.\nhttps://www.caphegroup.org/case-studies/observational-to-experimental`
  },
  {
    id: 2019,
    num: 19,
    slug: 'sensitivity-analysis-cea',
    topic: 'Evidence Guide · County Health Budgets',
    title: 'County Health Spending Links Show Higher Value Than Cost Under Three Federal Rates If Causal',
    scheduledDate: '2027-02-22',
    scheduledTime: '07:00 PST',
    scheduledLabel: 'Mon, Feb 22, 2027 · 7:00 AM PST',
    url: 'https://www.caphegroup.org/case-studies/sensitivity-analysis-cea',
    tetsUrl: 'https://tooearlytosay.com/research/health-policy/public-health-spending-regime-shifts/',
    text: `Do county health-value estimates still top cost under lower federal rates or wider bounds? Federal rules set three death-risk rates at $6.3M, $13.6M, and $20.7M.

Comparing rate and range checks shows what drives each review. If pre-2020 spending caused fewer deaths, the 2.38 yearly link spans 15.0:1 to 49.3:1 (5.4:1 using the unadjusted lower bound). Across 13-yr changes, the 4.32/100K/yr link (adj. p = 0.067, above 0.05) spans 27.2:1 to 89.4:1 if causal. For one care worker ($103,719 cost), 50% more units move visit pay from 6.5% to 9.8%. Plan and hospital savings reach $107,006 and $291,171.

Reports can list all three rates as non-cash values if causal and fund workers via plan contracts.

Read the full case study:
Case Study: https://www.caphegroup.org/case-studies/sensitivity-analysis-cea
Companion Analysis: https://tooearlytosay.com/research/health-policy/public-health-spending-regime-shifts/`,
    blueskyText: `Across $6.3M-$20.7M HHS rates, pre-2020 county links span 15.0:1-49.3:1 yearly (27.2:1-89.4:1 on 13-yr changes, adj. p = 0.067) only if causal, not cash. Care worker fees pay 6.5%-9.8% of cost vs. $107,006 plan savings.\nhttps://www.caphegroup.org/case-studies/sensitivity-analysis-cea`
  },
  {
    id: 2020,
    num: 20,
    slug: 'threat-regression-to-mean',
    topic: 'Evidence Guide · County Health Budgets',
    title: 'Five-Year County Averages Separate Lasting Rural Death Risk From High One-Year Rates',
    scheduledDate: '2027-02-24',
    scheduledTime: '07:00 PST',
    scheduledLabel: 'Wed, Feb 24, 2027 · 7:00 AM PST',
    url: 'https://www.caphegroup.org/case-studies/threat-regression-to-mean',
    tetsUrl: 'https://tooearlytosay.com/research/health-policy/public-health-spending-regime-shifts/',
    text: `Why does ranking rural health grants on one year of death rates misdirect county funding? In small counties, two or three deaths move the annual rate fast before returning toward normal next year.

Checking county headcounts and Poisson spread shows how much 1-year rates move by chance. In Alpine County (1,204 people), one death moves the yearly rate by 83.06 points, and 1-year spread reaches ±249.6. Size weights pull tiny rural rates 89.0% toward the regional mean. In counties up to 500K, 17 pre-COVID years link $10 per person to -2.42 deaths per 100K per year. Statewide across 57 counties, the link is -2.38 yearly and -4.32 per 100K/yr across 13-yr changes (adj. p = 0.067).

State grants can use 3-to-5-year means and size weights.

Read the full case study:
Case Study: https://www.caphegroup.org/case-studies/threat-regression-to-mean
Companion Analysis: https://tooearlytosay.com/research/health-policy/public-health-spending-regime-shifts/`,
    blueskyText: `In Alpine County (1,204 people), one death shifts the yearly rate by 83.06 per 100K, and 1-year random spread reaches ±249.6. Ranking rural grants on 5-year county means and size weights matches aid to lasting need.\nhttps://www.caphegroup.org/case-studies/threat-regression-to-mean`
  },
  {
    id: 2021,
    num: 21,
    slug: 'threat-history-solutions',
    topic: 'Evidence Guide · Medi-Cal & Claims',
    title: 'Checking Telehealth With Other Medicaid Care Shows Distinct Growth Rates as More Adults Join',
    scheduledDate: '2027-03-01',
    scheduledTime: '07:00 PST',
    scheduledLabel: 'Mon, Mar 1, 2027 · 7:00 AM PST',
    url: 'https://www.caphegroup.org/case-studies/threat-history-solutions',
    tetsUrl: 'https://tooearlytosay.com/research/methodology/when-to-use-did/',
    text: `What happens when telehealth reviews track telehealth billing codes without checking other Medicaid care? Paused renewals from 2020 to 2023 kept millions more adults enrolled across all care.

Comparing telehealth codes with other Medicaid codes over 84 months shows shared growth and shared 2024 drops. From 2019 to 2023, monthly telehealth billers rose +24.33% (91,399 to 113,638). Over those same years, billers on other Medicaid codes rose +18.71% (109,087 to 129,492). Subtracting other care leaves a +5.62 point gap in 2023 (+4.60 pp through 2024), or +0.78 pp after extending the +1.21 pp 2018-2019 gap.

Agencies can report +0.78 pp to +5.62 pp as a descriptive range rather than a causal gain and check both code groups together.

Read the full case study:
Case Study: https://www.caphegroup.org/case-studies/threat-history-solutions
Companion Analysis: https://tooearlytosay.com/research/methodology/when-to-use-did/`,
    blueskyText: `From 2019 to 2023, Medicaid telehealth billers rose +24.33%, while other codes rose +18.71% as renewals paused. Checking both groups gives a +0.78 pp to +5.62 pp range without claiming policy cause.\nhttps://www.caphegroup.org/case-studies/threat-history-solutions`
  },
  {
    id: 2022,
    num: 22,
    slug: 'parallel-trends-power',
    topic: 'Evidence Guide · County Health Budgets',
    title: 'Wide Error Ranges Before a Policy Can Miss Slow Differences in County Trends',
    scheduledDate: '2027-03-03',
    scheduledTime: '07:00 PST',
    scheduledLabel: 'Wed, Mar 3, 2027 · 7:00 AM PST',
    url: 'https://www.caphegroup.org/case-studies/parallel-trends-power',
    tetsUrl: 'https://tooearlytosay.com/research/methodology/parallel-trends-sensitivity/',
    text: `Does passing a three-year pre-law trend test prove two county groups would have changed at the same rate? Short pre-law windows often have wide error ranges that miss slow trend gaps.

Checking bounds in an article-reported 1,408-county study (not publicly reproduced) shows why p = 0.9997 starts review. Assuming zero trend gap gives a -0.47 point drop (-0.91 to -0.03 pp). Yet pre-law 95% ranges span -1.27 to +1.16 pp. At a 0.35x trend bound, the post-law 95% range (-0.96 to 0.00 pp) reaches zero. California's 17-year, 57-county records give longer pre-2020 history (2.38/100K/yr yearly and 4.32/100K/yr on 13-yr changes, adj. p = 0.067).

Budget teams can ask for pre-law 95% ranges, 1.0x bounds, and longer panels.

Read the full case study:
Case Study: https://www.caphegroup.org/case-studies/parallel-trends-power
Companion Analysis: https://tooearlytosay.com/research/methodology/parallel-trends-sensitivity/`,
    blueskyText: `In an article-reported 1,408-county study, pre-law checks pass (p = 0.9997) for a -0.47 pp drop, yet pre-law 95% ranges span -1.27 to +1.16 pp. At a 0.35x trend bound, the post-law range (-0.96 to 0.00 pp) reaches zero.\nhttps://www.caphegroup.org/case-studies/parallel-trends-power`
  }
];

const HELD_PFL_POSTS = [
  {
    num: 23,
    slug: 'selection-into-treatment',
    topic: 'Program Cost & Impact Model · Paid Family Leave',
    title: 'Higher Low-Wage Leave Pay and Small-Firm Job Rules Affect Who Uses Paid Family Leave',
    status: 'on_hold_pdf_only',
    pdfFile: 'outputs/caphe_case_study_selection_into_treatment.pdf',
    url: 'https://www.caphegroup.org/case-studies/selection-into-treatment',
    tetsUrl: '',
    text: `How do 90% low-wage pay and five-worker job rules shape who claims Paid Family Leave? All 18.5M workers in State Disability Insurance pay tax on all wages. Yet state pay ends at 8 weeks while job protection lasts 12 weeks at 5+ worker firms.

Suppose claimants use 35% of four added weeks across 369,600 modeled claims (+39,600 above 330,000) with a 30% employer offset. In our leave and tax model, gross SDI cash cost is $623.7M per year (1.345% tax rate). Net worker pay rises by $422.0M. Under SB 951's all-wage tax, the bottom two wage groups gain +$19.7M and +$3.3M net per year.

State teams can plan SDI reserves on $623.7M cash rather than the $1,910.0M full-use limit while clinics add WIC claim help.

Read the full case study:
https://www.caphegroup.org/case-studies/selection-into-treatment`,
    blueskyText: `Suppose Paid Family Leave claimants use 35% of four added weeks across 369,600 modeled claims (+39,600 added). Gross SDI cost is $623.7M/yr (1.345% rate). Net pay rises $422.0M, with +$19.7M net for the lowest wage tier.\nhttps://www.caphegroup.org/case-studies/selection-into-treatment`
  },
  {
    num: 24,
    slug: 'threat-maturation-solutions',
    topic: 'Program Cost & Impact Model · Paid Family Leave',
    title: 'Multi-Year Fund Models Separate Normal Payroll Growth From Paid-Leave Law Costs',
    status: 'on_hold_pdf_only',
    pdfFile: 'outputs/caphe_case_study_threat_maturation_solutions.pdf',
    url: 'https://www.caphegroup.org/case-studies/threat-maturation-solutions',
    tetsUrl: '',
    text: `How do state budget models separate normal wage growth from the cost of a Paid Family Leave law? Even without a new law, job and wage growth adds +$1.635B to 2026 SDI spending as claims move from 325,055 to 330,000.

In our six-year SDI fund simulation using EDD's May 2026 forecast, a 12-week plan at 35% added-week use adds +39,600 claims (369,600 total) and +$623.7M per year. Year-1 reserves move from $3.19B (18.2%) to $1.96B (10.8%) in 2026. That sits below EDD's 25% ($4.38B) operational reserve goal. Taxes on all wages raise reserves to $6.37B (30.4%) by 2030.

Budget teams can forecast routine growth first and pair six-year reserve tables with 1.345% tax rate options.

Read the full case study:
https://www.caphegroup.org/case-studies/threat-maturation-solutions`,
    blueskyText: `In our 6-year SDI fund simulation, normal job and wage growth adds +$1.635B in 2026. A modeled 12-week leave plan adds +$623.7M/yr. Reserves sit at 10.8% ($1.96B) in 2026 before reaching 30.4% ($6.37B) by 2030.\nhttps://www.caphegroup.org/case-studies/threat-maturation-solutions`
  }
];

const BANNED_SUBSTRINGS = [
  '9.16', '8.93', '9.10', '314.1', '124.6', '125-to-1', '52-to-1',
  '57.7-to-1', '189.6-to-1', '44.0-to-1', '109,170', '143,266',
  '-28.4', '-8.11', '-20.3', '-22.7', '89.4%', '/methods-lab',
  '$407,006', '$852,900', '$853,220', '1,197 county-years',
  '152,706', '492,043', '161,315', 'statutory benchmark'
];

// Style-pass & data-lock audit across all 22 scheduled + 2 held posts
let issues = 0;
for (const p of [...SCHEDULED_POSTS, ...HELD_PFL_POSTS]) {
  const combined = `${p.title}\n${p.text}\n${p.blueskyText}`;
  if (/—/.test(combined)) { console.error(`Post ${p.num} has em-dash`); issues++; }
  if (/;/.test(combined)) { console.error(`Post ${p.num} has semicolon`); issues++; }
  if (/\b(you|your|yours|yourself)\b/i.test(combined)) { console.error(`Post ${p.num} has 2nd person`); issues++; }
  if (/\bground(ing|ed|s)?\b/i.test(combined)) { console.error(`Post ${p.num} has ground* word`); issues++; }
  if (/Methods Lab/i.test(combined)) { console.error(`Post ${p.num} has Methods Lab`); issues++; }
  for (const bad of BANNED_SUBSTRINGS) {
    if (combined.includes(bad)) { console.error(`Post ${p.num} has retired token ${bad}`); issues++; }
  }
  if (!p.blueskyText || p.blueskyText.length < 120 || p.blueskyText.length > 285) {
    console.error(`Post ${p.num} blueskyText length ${p.blueskyText ? p.blueskyText.length : 0} outside [120, 285]`);
    issues++;
  }
}
if (issues > 0) process.exit(1);
console.log('Style-pass verified across all 22 scheduled posts + 2 held PFL posts (0 issues).');

const rootDir = path.join(__dirname, '..');

// 1. Write docs/caphe_scheduled_posts_2026_2027.json
const scheduleJsonPath = path.join(rootDir, 'docs', 'caphe_scheduled_posts_2026_2027.json');
const schedulePayload = {
  site: 'caphe',
  cadence: 'Mondays and Wednesdays at 7:00 AM PST (skipping Dec 21, 23, 28, 30)',
  startDate: '2026-12-07',
  endDate: '2027-03-03',
  skippedDates: ['2026-12-21', '2026-12-23', '2026-12-28', '2026-12-30'],
  scheduledCount: SCHEDULED_POSTS.length,
  heldCount: HELD_PFL_POSTS.length,
  scheduledPosts: SCHEDULED_POSTS,
  heldPosts: HELD_PFL_POSTS
};
fs.writeFileSync(scheduleJsonPath, JSON.stringify(schedulePayload, null, 2) + '\n', 'utf8');
console.log('Wrote:', scheduleJsonPath);

// 2. Write outputs/caphe_website_manager_posts.json
const outputsDir = path.join(rootDir, 'outputs');
fs.mkdirSync(outputsDir, { recursive: true });
const wmCapheJsonPath = path.join(outputsDir, 'caphe_website_manager_posts.json');
fs.writeFileSync(wmCapheJsonPath, JSON.stringify({
  site: 'caphe',
  handle: '@caphegroup.org',
  platforms: ['linkedin', 'bluesky'],
  schedule: 'Monday/Wednesday 07:00 PST (skipping Dec 21, 23, 28, 30)',
  posts: SCHEDULED_POSTS.map(p => ({
    id: `caphe-case-study-${String(p.num).padStart(2, '0')}-${p.slug}`,
    site: 'caphe',
    status: 'scheduled',
    scheduled_for: p.scheduledDate,
    scheduled_time: '07:00 PST',
    scheduled_iso: `${p.scheduledDate}T07:00:00-08:00`,
    platforms: ['linkedin', 'bluesky'],
    title: p.title,
    url: p.url,
    tets_companion_url: p.tetsUrl || null,
    text: p.text,
    bluesky_text: p.blueskyText
  }))
}, null, 2) + '\n', 'utf8');
console.log('Wrote:', wmCapheJsonPath);

// 3. Write docs/CAPHE_24_CASE_STUDY_SOCIAL_POSTS.md
let md = `# CAPHE Social Posts: 22 Scheduled Case Studies (Mon/Wed 7:00 AM PST) + 2 Held Paid Family Leave Previews\n\n`;
md += `- **Account:** \`CAPHE\` (\`https://www.linkedin.com/company/california-association-of-public-health-economists/\` & \`@caphegroup.org\` on Bluesky)\n`;
md += `- **Schedule Cadence:** Every **Monday and Wednesday at 7:00 AM PST**, starting **Monday, December 7, 2026** through **Wednesday, March 3, 2027** (22 scheduled posts, skipping Christmas week Dec 21 & 23 and New Year's week Dec 28 & 30).\n`;
md += `- **Held Paid Family Leave Case Studies (PDF Previews Only):** Posts #23 (\`selection-into-treatment\`) and #24 (\`threat-maturation-solutions\`) are held off from scheduling and kept in unlisted \`noindex\` mode with PDF snapshots in \`outputs/\`.\n\n---\n\n`;

for (const p of SCHEDULED_POSTS) {
  md += `## Post #${p.num}: ${p.title} (\`${p.slug}\`)\n`;
  md += `- **Schedule:** **${p.scheduledLabel}** (\`${p.scheduledDate} 07:00 PST\`) · **Status:** \`SCHEDULED (CAPHE)\`\n`;
  md += `- **Topic:** ${p.topic}\n`;
  md += `- **Case Study URL:** ${p.url}\n`;
  if (p.tetsUrl) md += `- **Companion TETS Article:** ${p.tetsUrl}\n`;
  md += `\n**LinkedIn:**\n\n${p.text}\n\n**Bluesky (<=295 chars):**\n\n${p.blueskyText}\n\n---\n\n`;
}

md += `## Held Off (PDF Preview Created · Not Scheduled)\n\n`;
for (const p of HELD_PFL_POSTS) {
  md += `### Held Post #${p.num}: ${p.title} (\`${p.slug}\`)\n`;
  md += `- **Status:** \`ON HOLD · PDF PREVIEW ONLY\` (\`${p.pdfFile}\`)\n`;
  md += `- **Topic:** ${p.topic}\n`;
  md += `- **Unlisted Direct URL:** ${p.url}\n\n`;
  md += `**LinkedIn:**\n\n${p.text}\n\n**Bluesky (<=295 chars):**\n\n${p.blueskyText}\n\n---\n\n`;
}

const mdPath = path.join(rootDir, 'docs', 'CAPHE_24_CASE_STUDY_SOCIAL_POSTS.md');
fs.writeFileSync(mdPath, md, 'utf8');
console.log('Updated:', mdPath);

function hashSeedCopy(s) {
  let h = 0x811c9dc5;
  const str = String(s || '');
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

// 4. Update docs/social-scheduler.html (preserving operator-managed state via loadInitialPosts)
const schedulerFormatPosts = SCHEDULED_POSTS.map(p => ({
  id: p.id,
  site: 'caphe',
  text: p.text,
  blueskyText: p.blueskyText,
  platforms: ['linkedin', 'bluesky'],
  status: 'scheduled',
  url: p.tetsUrl || p.url,
  rationale: `CAPHE Case Study #${p.num} (${p.topic}) · Scheduled ${p.scheduledLabel}`,
  link: p.url.replace(/^https:\/\//, ''),
  imageType: 'data-viz',
  imageUrl: '',
  imagePrompt: '',
  scheduledDate: p.scheduledDate,
  scheduledTime: '07:00 PST',
  seedVersion: 'caphe-v243-dec07',
  seedTextHash: hashSeedCopy(p.text),
  seedBlueskyHash: hashSeedCopy(p.blueskyText),
  createdAt: 1793145600000 + p.num * 1000
}));

const schedulerHtmlPath = path.join(rootDir, 'docs', 'social-scheduler.html');
if (fs.existsSync(schedulerHtmlPath)) {
  let html = fs.readFileSync(schedulerHtmlPath, 'utf8');
  const oldLoaderRe = /\/\/ Load from localStorage[\s\S]*?renderCalendar\(\);/;
  const newLoader = `// Load from localStorage without overwriting operator-managed state
            loadInitialPosts();

            renderCalendar();`;
  if (oldLoaderRe.test(html)) {
    html = html.replace(oldLoaderRe, newLoader);
  }
  const serialized = JSON.stringify(schedulerFormatPosts, null, 16).slice(1, -1).trim();
  const sampleRe = /function getSamplePosts\(\)\s*\{\s*return\s*\[([\s\S]*?)\n\s*\];\s*\}/;
  if (sampleRe.test(html)) {
    html = html.replace(sampleRe, (m, inner) => {
      const cleanedInner = inner.replace(/\/\/ CAPHE_22_CASE_STUDIES_START[\s\S]*?\/\/ CAPHE_22_CASE_STUDIES_END,?\s*/g, '');
      return `function getSamplePosts() {\n            return [\n                // CAPHE_22_CASE_STUDIES_START\n                ${serialized},\n                // CAPHE_22_CASE_STUDIES_END\n${cleanedInner}\n            ];\n        }`;
    });
  }
  fs.writeFileSync(schedulerHtmlPath, html, 'utf8');
  console.log('Updated scheduler:', schedulerHtmlPath);
}
