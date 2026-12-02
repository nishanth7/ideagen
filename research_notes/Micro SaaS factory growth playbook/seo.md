# SEO for a Micro-SaaS Factory (2025-2026): What Works, What Google Penalizes, and What Can Be Safely Automated

Research date: 2 Dec 2026. Older information is flagged with its year. Where a figure comes only from a secondary or vendor source, that is stated. URLs marked "(not re-fetched)" are well-known primary pages cited from prior knowledge, not verified in this session.

---

## 1. Google's current policies on AI and automated content

### Takeaway
Google does not penalize AI as such. It penalizes **pages made at scale mainly to rank** ("scaled content abuse"), whether people or LLMs wrote them. Its systems have hit AI content farms and low-value programmatic sites hard in every major update since March 2024, including March 2026. Google can lose trust in a whole site because of its low-value pages, and recovery is slow.

### Cited Findings
- **The March 2024 turning point (5 Mar 2024):** Google strengthened its core ranking systems and added three spam policies: expired domain abuse, scaled content abuse and site reputation abuse. Site reputation abuse took effect on **5 May 2024**. Google also said "There's no longer one signal or system used" to judge helpfulness; the helpful content system was folded into core ranking. — [Google Search Central blog, Mar 2024](https://developers.google.com/search/blog/2024/03/core-update-spam-policies)
- **AI and automation:** "use of automation, including generative AI, is spam if the primary purpose is manipulating ranking in Search results." Scaled content abuse applies whether content comes from automation, people or a mix. — [Google, Mar 2024](https://developers.google.com/search/blog/2024/03/core-update-spam-policies)
- **Current wording of the spam policies:**
  - **Scaled content abuse** is "when many pages are generated for the primary purpose of manipulating search rankings." The policy's own example: "Using generative AI tools or other similar tools to generate many pages without adding value for users."
  - **Doorway abuse** is "when sites or pages are created to rank for specific, similar search queries." Example: "substantially similar pages that are closer to search results than a clearly defined, browseable hierarchy."
  - **Expired domain abuse** is buying an expired domain and repurposing it mainly to manipulate rankings.
  - **Thin affiliation** is copied merchant descriptions plus affiliate links, with no added value.
  - The spam policies also cover "attempting to manipulate generative AI responses in Google Search."
  - Source: [Google spam policies](https://developers.google.com/search/docs/essentials/spam-policies)
- **Site reputation abuse, clarified 19 Nov 2024 (updated Dec 2024 and Jan 2025):**
  - "no amount of first-party involvement alters the fundamental third-party nature of the content."
  - Moving offending content to a subdomain or subdirectory of the same domain "doesn't resolve the underlying issue" and may be treated as circumvention.
  - It is enforced through **manual actions**, which are reported in Search Console.
  - Google separately runs systems that may treat an independent or very different section of a site as a standalone site. Such a section can lose site-wide signals, which Google says is not a demotion.
  - Source: [Google Search Central blog, Nov 2024](https://developers.google.com/search/blog/2024/11/site-reputation-abuse)
- **Google's AI content guidance:**
  - 2023 position: what matters is quality, not how content was produced. Content should be helpful, original and show E-E-A-T. Disclosing AI use is useful where readers would reasonably ask "How was this created?" — [Google, Feb 2023](https://developers.google.com/search/blog/2023/02/google-search-and-ai-content)
  - The current documentation says generative AI is useful for research and for adding structure. It warns that generating many pages without value may violate the scaled content abuse policy. — [Google: using gen-AI content](https://developers.google.com/search/docs/fundamentals/using-gen-ai-content)
  - Secondary reports say the page was updated around **1 Oct 2026** with a section on accuracy, quality and relevance, including advice to manually fact-check AI content before publishing. **Not verified against the live page.**
- **What happened to AI content farms in 2024:** Originality.ai examined about 79,000 sites and found 1,446 (about 2%) fully deindexed by manual action in March 2024. In a small sample of 14 deindexed sites, all showed signs of AI content, and 7 had over 90% AI content. Caveats: Originality.ai sells AI detectors and the sample was small. — [Originality.ai](https://originality.ai/blog/google-march-2024-manual-action-ai-update-list); [SEJ coverage](https://www.searchenginejournal.com/googles-march-2024-core-update-impact-hundreds-of-websites-deindexed/510981/)
- **March 2026 core update (27 Mar to about 8 Apr 2026), observed by analysts:**
  - Glenn Gabe reported on 3 Apr 2026 that several AI tool sites with mostly AI-generated content dropped for thousands of queries.
  - SISTRIX and Amsive data show brand sites, government sites and content originators gained, while aggregators and UGC platforms lost.
  - A separate spam update ran 24–25 Mar 2026.
  - Loss figures of "60–80%" for AI content farms could not be traced to a primary dataset.
  - Sources: [Search Engine Land](https://searchengineland.com/march-2026-google-core-update-what-changed-474397); [ppc.land](https://ppc.land/march-2026-google-core-update-hit-aggregators-harder-than-december/); [TechWyse/Amsive](https://www.techwyse.com/news/industry-news/google-march-2026-core-update-aggregators-ugc-visibility-loss)
- **Site-wide distrust (John Mueller via Bluesky, reported 7 Sep 2026):**
  - Programmatic SEO "often leads to a site that's either spam, borderline spam, or low quality."
  - Google's "systems have possibly lost faith in your site providing good value to users based on the old pages."
  - "It's easy to spin something up with many pages, it's hard to provide real value to users."
  - Recovery "tends to take time & significant effort."
  - Source: [Search Engine Roundtable, Sep 2026](https://www.seroundtable.com/google-lose-faith-42032.html)
- **Unverified later items:** ppc.land says Google stated on 15 May 2026 that its spam policies apply to AI Overviews and AI Mode, and that a September 2026 spam update targeted scaled content. I could not confirm these from Google. — [ppc.land](https://ppc.land/scaled-content-abuse/)
- **Quality raters:** In January 2025, Google's rater guidelines gained a section on scaled content abuse. Raters were told content that is mostly AI-generated with little effort or added value can be rated Lowest. — [Search Engine Land](https://searchengineland.com/google-quality-raters-content-ai-generated-lowest-quality-454161)
- **Google's 2026 guide to generative AI features in Search** stresses valuable, unique content. — [Google, May 2026](https://developers.google.com/search/blog/2026/05/a-new-resource-for-optimizing)

### Inferences
- The test Google applies is the **purpose and value of each page**, not who or what wrote it. A factory that produces pages because a template allows it, not because users search for them and the page answers better than existing results, is the textbook case of scaled content abuse.
- Distrust can spread across a whole site, so a few hundred weak programmatic pages can suppress the good pages on the same host. Pruning matters as much as publishing.
- Expired domain abuse rules out a common shortcut: buying aged or expired domains for new products.
- Site reputation abuse mainly targets publishers hosting third-party content. It becomes relevant if the factory ever rents or lends subdomains to others, or publishes affiliate or partner content on the studio domain.

### Gaps
- I did not fetch Google's official list of 2025–2026 core and spam update dates. The Search Status Dashboard is the authoritative source.
- I found no reliable data on how many AI-generated pages per site trigger action. Google publishes no threshold.

---

## 2. Programmatic SEO that still works, and where it fails

### Takeaway
Programmatic SEO works when every page sits on **unique data or a working tool** that the searcher actually wants: currency pairs with a live converter (Wise) or real integration pairs with actual workflows (Zapier). It fails when pages are templated text with only the keyword swapped. Google's own doorway example describes exactly that kind of page set.

### Cited Findings
- **Wise:** Ahrefs estimated about 14,888 pages and about 4.67M monthly organic visits from currency pages. Each page has a working conversion tool, a rate-history chart, a short guide and links to related currency pages. Other blogs claim 90M+ visits; those figures are unverified. — [Ahrefs: programmatic SEO](https://ahrefs.com/blog/programmatic-seo)
- **Zapier:** Integration pages ("App A + App B") number in the tens of thousands or more; estimates vary widely. Ahrefs notes they also capture branded searches. Each page is backed by real integration data and templates. — [Ahrefs Zapier case study](https://ahrefs.com/blog/zapier-seo-case-study); [Zapier on programmatic SEO](https://zapier.com/blog/programmatic-seo)
- **Failure patterns:**
  - A founder's programmatic pages were deindexed for quality reasons, with no manual action, and later recovered after improvement. — [SEJ](https://www.searchenginejournal.com/why-website-deindexed-by-google-for-programmatic-seo-bounced-back/552179/)
  - Mueller's 2026 comment (section 1) came from a site that generated pages from lists of domains, technologies and attributes. — [SER](https://www.seroundtable.com/google-lose-faith-42032.html)
  - Glenn Gabe's view, as summarized secondhand: programmatic SEO is not the problem in itself; scaled content abuse is.
- **The doorway test:** "substantially similar pages that are closer to search results than a clearly defined, browseable hierarchy" are doorway abuse. — [Google spam policies](https://developers.google.com/search/docs/essentials/spam-policies)
- Many 2025–2026 blog statistics (for example "94% of pages disappeared" or "68% stayed indexed") come from unsourced DEV Community posts and should not be relied on. — e.g. [dev.to](https://dev.to/garvit_sharda/programmatic-seo-in-2026-how-to-ship-10000-pages-without-getting-deindexed-485k)

### Inferences
Quality bar for each programmatic page type:
- **"X alternatives" and "X vs Y":** These work only with real, current comparison data (pricing, features, limits) and an honest verdict, including where the competitor wins. LLM-written comparisons without verified data risk factual errors and look like scaled content.
- **Integration pages:** Publish only for integrations that actually exist.
- **Templates and calculators:** Strongest for micro-SaaS, because the page *is* the tool, which makes it engineering-as-marketing.
- **Glossaries:** Weakest. Generic definitions compete directly with AI Overviews and add little.

A practical threshold: each page should have at least one element a competitor's page or AI Overview cannot give, such as live data, a working tool, original screenshots or real usage numbers. Each page should also show demand (impressions or a known query), and it should not be near-duplicate text.

### Gaps
- I did not verify Nomad List or G2 case studies in this session.
- Google publishes no numeric uniqueness threshold. Any similarity cutoff is a heuristic.

---

## 3. Subdomains vs subfolders vs separate domains for a portfolio

### Takeaway
Google says it has no ranking preference between subdomains and subfolders. Its systems decide whether a section is "part of the site" or "a separate site." Many unrelated product subdomains on one studio domain will probably be treated as **separate sites with little inherited authority**, while still sharing a brand and possibly a "neighborhood" reputation. Mueller has warned that hosts full of low-effort subdomains carry a quality drag.

### Cited Findings
- Mueller: Google has no preference between subdomains and subdirectories for indexing or ranking. Choose what is easiest to manage, and use a subdomain when the content is something different. Each subdomain must be verified separately in Search Console (Domain properties cover all). — [SEJ](https://www.searchenginejournal.com/google-treats-subdomains-subdirectories-john-mueller-says/254687/); [SER 2016](https://seroundtable.com/google-treat-subdomains-vs-subdirectories-22485.html)
- Google can recognize when sections are really separate sites and treat them that way. Mueller said this in a 2016 Hangout, and Google repeated it in Nov 2024: independent sections may be evaluated as standalone sites without site-wide signals. — [SEJ](https://www.searchenginejournal.com/google-treats-subdomains-subdirectories-john-mueller-says/254687/); [Google Nov 2024](https://developers.google.com/search/blog/2024/11/site-reputation-abuse)
- Ahrefs: subdomains closely linked to the main site tend to be treated as part of it; disconnected ones may be treated as separate. Practitioners such as Bruce Clay report data that often favors subfolders. — [Ahrefs](https://ahrefs.com/blog/subdomain-vs-subfolder); [Bruce Clay](https://www.bruceclay.com/blog/subdomains-vs-subdirectories-seo/)
- Mueller (2025) warned that free subdomain hosting platforms attract "a lot of spam & low-effort content," which makes it harder for good sites on them to stand out. He gave the same caution about cheap TLDs. — [SEJ](https://www.searchenginejournal.com/googles-mueller-free-subdomain-hosting-makes-seo-harder/565249/); [SER](https://www.seroundtable.com/google-warns-free-subdomain-hosts-40783.html)
- Moving problem content to a subdomain or subfolder of the same domain doesn't escape a site reputation abuse issue. Moving it to a new domain with no reputation is "far less likely" to cause a problem. — [Google Nov 2024](https://developers.google.com/search/blog/2024/11/site-reputation-abuse)
- I found **no Google statement that spam on one subdomain triggers a penalty on the whole domain**. The evidence for shared risk is indirect: the "bad neighborhood" effect and site-level quality judgments. — [SER](https://www.seroundtable.com/google-subdomains-spam-27815.html)

### Inferences
Trade-offs for the factory:
- **Subdomains (slug.studio.com):** Cheapest and fastest, with one DNS wildcard and one Domain property in Search Console. Each product probably starts from near-zero authority. A cluster of thin or abandoned product subdomains may make the whole studio domain look like a low-quality platform.
- **Subfolders (studio.com/slug):** Concentrate authority and links on one host. Every product inherits the studio's reputation, but one bad product drags on all of them, and the site-wide "lost faith" effect applies directly.
- **Separate domains:** Best isolation and a clean exit (a product can be sold or moved). Costs about $10–15 per year each. Each starts from zero authority.

Recommended pattern for this founder:
- Validate ideas on subdomains with **noindex** (or minimal indexable pages) until a product shows traction.
- Move winners to their own domain, or to a well-linked subfolder, before investing in SEO.
- Delete or noindex dead products quickly so the studio host never accumulates abandoned or thin sites.
- Never let third parties publish on the studio domain.

### Gaps
- There is no quantified study of authority transfer from a parent domain to unlinked subdomains.
- Google has not stated how it treats many unrelated subdomains owned by one operator.

---

## 4. Technical SEO essentials for small static landing pages

### Takeaway
Static landing pages are technically easy to get right: fast HTML, a unique title and meta description, a self-referencing canonical, an XML sitemap, a Search Console Domain property, and accurate SoftwareApplication or Organization schema. The main risks are indexing and "crawled, not indexed" status on new domains, not technical errors. Shortcuts such as Google's Indexing API do not apply to ordinary pages.

### Cited Findings
- **Google Indexing API:** Only for pages with JobPosting or BroadcastEvent (livestream) markup. The default quota is 200, and Google says not to get around limits with multiple accounts. Mueller: for anything else, use XML sitemaps. — [Google Indexing API docs](https://developers.google.com/search/apis/indexing-api/v3/using-api); [SER 2019](https://www.seroundtable.com/google-indexing-api-not-for-all-content-27668.html)
- **IndexNow:** Launched in Oct 2021 by Bing and Yandex. Also supported by Seznam, Naver, and Yep (Ahrefs, Mar 2025). **Google has not adopted it** as of the sources found, which are mostly 2024–2025. It is useful for Bing, which also feeds other engines and AI assistants built on Bing's index. — [Wikipedia](https://en.wikipedia.org/wiki/IndexNow); [Bing blog, Dec 2024](https://blogs.bing.com/webmaster/December-2024/Look-How-Far-We-ve-Come-IIndexNow-Expands-Adoption-Across-Industries); [Ahrefs](https://ahrefs.com/blog/ja/indexnow-yep-ahrefs/)
- **Structured data:**
  - June 2025: Google phased out several little-used rich results.
  - November 2025: Google announced it would remove those types from Search Console and the API from January 2026.
  - **FAQ rich results were retired from all Search results on 7 May 2026** (per SEJ and Search Engine Land coverage). FAQPage markup stays valid and is still used to understand content.
  - Unused structured data does not hurt rankings.
  - Sources: [Google, Jun 2025](https://developers.google.com/search/blog/2025/06/simplifying-search-results); [Google, Nov 2025](https://developers.google.com/search/blog/2025/11/update-on-our-efforts); [SEJ](https://www.searchenginejournal.com/google-drops-faq-rich-results/574429/); [Search Engine Land](https://searchengineland.com/google-to-no-longer-support-faq-rich-results-476957)
  - I found no report that SoftwareApplication was deprecated. Its documentation (with rating and offers properties) is at [Google SoftwareApplication docs](https://developers.google.com/search/docs/appearance/structured-data/software-app) (not re-fetched).
- **Core Web Vitals:** INP replaced FID in March 2024. Current "good" thresholds: LCP ≤ 2.5s, INP ≤ 200ms, CLS ≤ 0.1. — [web.dev Core Web Vitals](https://web.dev/articles/vitals) (not re-fetched)
- **Ranking new pages is now harder:** Ahrefs' 2025 rerun found about 1.74% of new pages reached the top 10 within a year, down from 5.7% in 2017. A cleaner sample of non-empty English pages gave 6.11%. Of pages that did reach the top 10, about 40.8% did so within a month. Only 13.7% of top-10 pages were under a year old, down from 22%. — [Ahrefs](https://ahrefs.com/blog/how-long-does-it-take-to-rank/)

### Inferences
- Static HTML on a CDN passes Core Web Vitals almost by default. Watch for heavy hero images, client-side frameworks and third-party chat or analytics scripts.
- Do not add review or aggregateRating schema without real reviews. Marking up fake ratings is a structured data policy violation. FAQ schema now produces no rich result, so it is optional.
- The Search Console API (Search Analytics and URL Inspection) is the right automation surface for monitoring. It is read-only for indexing purposes; there is no "force index" API for normal pages.
- "Crawled – currently not indexed" on a new subdomain usually means Google sees the page as low value. It is a quality signal, not a technical bug.

### Gaps
- I did not verify the URL Inspection API quotas (I recall about 2,000 per day per property; unconfirmed).
- I did not verify whether Google has tested IndexNow in 2026.
- There is no sourced evidence on a "sandbox" for new domains. Google has historically denied a sandbox exists, but the Ahrefs age data shows new pages and sites rarely rank quickly.

---

## 5. Keyword research for micro-SaaS on a zero budget

### Takeaway
I did not research this area deeply in this session (tool-call budget). The points below are mostly practitioner consensus and should be treated as inference.

### Cited Findings
- Only about 1.74–6.11% of new pages reach the top 10 within a year. Older pages dominate the top 10. — [Ahrefs](https://ahrefs.com/blog/how-long-does-it-take-to-rank/)
- Mueller noted that new sites in highly competitive topics face an uphill battle regardless of hosting. — [SEJ](https://www.searchenginejournal.com/googles-mueller-free-subdomain-hosting-makes-seo-harder/565249/)

### Inferences
- **Target bottom-of-funnel, long-tail, low-competition queries**, for example "[task] tool for [niche]", "[competitor] alternative for [use case]", "how to [job] in [tool]", or "[file type] to [file type] converter". New domains cannot win head terms, and these queries also convert.
- **Free sources:**
  - Google autocomplete and People Also Ask.
  - Related searches.
  - Google Keyword Planner, which gives ranges without ad spend.
  - Reddit and forum threads, for the language users actually use. Note that since 2024 Reddit itself ranks for many of these queries.
  - Bing Webmaster Tools keyword research.
  - **Google Search Console impressions after launch.** This is the most reliable demand signal for a new site.
- **The "page 2 → improve" loop:** pages with impressions but positions 8–30 are the best candidates for improvement.

### Gaps
- No primary sources were collected on free keyword tool accuracy or Reddit-sourced keyword effectiveness.
- No data was collected on micro-SaaS-specific conversion rates by intent.

---

## 6. Free tools as SEO assets, and ethical link building

### Takeaway
A free, useful tool (calculator, converter, generator, checker) is the strongest SEO asset a micro-SaaS can ship. Wise's converter pages are the large-scale proof. Links come from:
- Product directories and launch platforms.
- Integration partners' marketplaces.
- Expert-quote platforms that replaced HARO.

### Cited Findings
- Wise's programmatic pages are built around a working converter tool plus charts. — [Ahrefs](https://ahrefs.com/blog/programmatic-seo)
- **HARO replacements:**
  - **Featured.com** bought the HARO brand from Cision in April 2025 and relaunched it; emails resumed on 22 Apr 2025.
  - **Source of Sources** (free, email-based) was started by HARO founder Peter Shankman.
  - **Qwoted** requires approval as a source. Paid tiers are reported at $49–$149 per month (sources conflict).
  - **Help a B2B Writer** suits SaaS experts.
  - Sources: [Search Engine Land](https://searchengineland.com/guide/haro-alternatives); [BuzzStream](https://www.buzzstream.com/blog/haro-alternatives/); [Siege Media](https://www.siegemedia.com/marketing/haro-alternatives)
- Turnaround figures (Featured about 18 days, SOS about 42 days) come from a single vendor table and are unreliable. — [BuzzStream](https://www.buzzstream.com/blog/haro-alternatives/)

### Inferences
- **Ethical link sources for a solo founder:**
  - Relevant product directories (Product Hunt, niche SaaS directories, "awesome-" lists on GitHub).
  - Integration partners' app marketplaces.
  - Answering expert queries with real expertise (Featured, SOS, Help a B2B Writer).
  - Embeddable widgets that carry an attribution link (keep it nofollow or brand-anchored to avoid link-scheme issues).
  - Original data from the product's own usage, as digital PR.
- **Avoid:** buying links, PBNs, mass directory blasts, reciprocal link rings, and **cross-linking all factory products to each other with keyword anchors**. That pattern looks like a link network.

### Gaps
- I did not collect primary case studies on engineering-as-marketing ROI (for example HubSpot Website Grader or Ahrefs' free tools) in this session.

---

## 7. Realistic timelines and traffic expectations

### Takeaway
Expect a new domain or subdomain to take **months, often 6–12 or more**, to get meaningful Google traffic. Most new pages never reach the top 10. SEO is a compounding channel for products that already show traction, not a validation channel for new ideas.

### Cited Findings
- 1.74% (all new URLs) to 6.11% (non-empty English pages) of new pages reach the top 10 within a year. Of those that do, about 40.8% get there within the first month. Top-10 pages are mostly older than a year. — [Ahrefs, 2025](https://ahrefs.com/blog/how-long-does-it-take-to-rank/)
- Recovering from lost trust "tends to take time & significant effort." — [Mueller via SER, Sep 2026](https://www.seroundtable.com/google-lose-faith-42032.html)

### Inferences
- For idea validation (days to weeks), SEO is useless. Use direct channels instead: communities, launch sites and outreach. Keep SEO setup lightweight on unvalidated ideas, and invest only after traction.
- The fact that 40% of eventual winners rank within a month suggests a useful rule: if a page has no impressions or rankings after 2–3 months, improving or merging it beats waiting.

### Gaps
- There is no reliable benchmark for "typical micro-SaaS organic visits at month 6 or 12". Indie founder reports vary widely and are anecdotal.

---

## 8. Which SEO tasks can be automated safely, and which need human review

### Takeaway
Automate the **mechanical and technical** work and the **data-driven monitoring**. Use LLMs to **draft** from verified data. Keep a **human gate** on publishing intent, facts, comparison claims, and the decision to index a page.

### Cited Findings
- Google says AI is fine for research and adding structure. Generating many pages without added value violates the scaled content abuse policy. — [Google gen-AI guidance](https://developers.google.com/search/docs/fundamentals/using-gen-ai-content)
- Raters rate AI content made with low effort and no added value as Lowest. — [Search Engine Land](https://searchengineland.com/google-quality-raters-content-ai-generated-lowest-quality-454161)
- Google does not accept a site's claims about how content was produced at face value; it judges the result. — [Google Nov 2024](https://developers.google.com/search/blog/2024/11/site-reputation-abuse)

### Inferences
**Safe to fully automate:**
- Titles, meta descriptions and canonicals.
- Sitemaps with accurate lastmod, robots.txt and noindex control.
- Schema generated from real product data.
- Image compression and Core Web Vitals checks.
- Internal linking within a product.
- IndexNow pings.
- Search Console data pulls and URL Inspection status checks.
- Broken-link checks.
- Duplicate and near-duplicate detection.
- Keyword clustering and SERP-intent classification.

**Automate as drafts, then send to human review:**
- Landing page copy, FAQs, "X vs Y" and "alternatives" pages, how-to articles, glossary entries.
- Outreach emails to directories and journalists. Sending a message on someone's behalf needs human approval anyway.

**Human only:**
- Deciding which pages deserve to exist.
- Verifying competitor facts and pricing.
- First-hand experience: screenshots, real results, the founder's story.
- Choosing links and partnerships.
- Responding to manual actions.

---

## Implications for the factory app

**Structure and isolation**
1. **Noindex by default on every new subdomain.** Release a product to indexing only after a gate: a human checkbox plus a traction signal (signups or waitlist count) and passing quality checks. This keeps the studio host from collecting dozens of thin, abandoned sites.
2. **Graduation path:** a one-click "promote" that moves a product to its own domain (or a subfolder) with 301 redirects and a sitemap update. A "retire" action that noindexes the product or returns 410 and removes it from sitemaps.
3. **No cross-product link network.** At most, a single nofollow "Made by Studio" footer link. No keyword-anchor links between products.
4. **Never host third-party or affiliate content** on the studio domain (site reputation abuse risk). Never buy expired domains for products (expired domain abuse).

**Technical SEO autopilot (safe to automate)**
5. Static HTML on a CDN, with a per-product build that checks Core Web Vitals budgets (LCP ≤ 2.5s, INP ≤ 200ms, CLS ≤ 0.1) via Lighthouse in CI.
6. Generate a unique title and meta description, a self-canonical, Open Graph tags, robots.txt and an XML sitemap with **truthful lastmod** for each product.
7. **Schema from real data only:**
   - SoftwareApplication or WebApplication (name, category, operating system, offers or price) plus Organization.
   - FAQPage is optional, since it no longer gives a rich result.
   - **Never generate aggregateRating or review schema without real reviews.**
8. Search Console integration:
   - One Domain property for the studio domain covers all subdomains.
   - Submit sitemaps through the API.
   - Run nightly Search Analytics pulls into a per-product dashboard showing impressions, clicks, position and "crawled – not indexed" counts.
   - **Do not use Google's Indexing API** for normal pages; it is policy-restricted.
9. Send IndexNow pings on publish and update (Bing, Yandex, Naver, Seznam, Yep). Treat this as a complement to sitemaps, not a Google tool.

**Content generation guardrails**
10. **A data-first template rule:** a programmatic page type (alternatives, vs, integrations, use-cases) can only be generated when a structured record with verified facts exists, with source URLs and a check date. The LLM writes prose *from* that record and must not invent facts.
11. **A uniqueness gate:** block publishing when a page's text similarity to sibling pages exceeds a threshold, for example over 70% shared content. This is a heuristic; Google sets no number. Also require at least one unique element per page (a tool, live data, original screenshot or real metric).
12. **A demand gate:** generate a page only for a query with evidence of demand: autocomplete or PAA presence, Keyword Planner volume, Reddit or forum mentions, or Search Console impressions. Cap new indexable pages per product per week (for example 5–20) to avoid scale spikes.
13. **A human review queue** for every indexable page. Show the source data, the AI draft, a list of factual claims, and a diff against sibling pages. Require approval before indexing. Log who approved it, to support E-E-A-T and accountability.
14. **AI disclosure and authorship:** a real founder bio and an about page per product, with optional disclosure where users would reasonably ask how content was made.

**Growth loops**
15. A **free-tool generator:** for each product, scaffold one genuinely useful free tool (calculator, converter, checker) as the primary SEO page.
16. **Search Console–driven improvement:**
    - Weekly, surface pages at positions 8–30 with impressions and suggest edits for human review.
    - Flag pages with zero impressions after 90 days for merge, improvement or noindex. Automate pruning suggestions, not automatic deletion.
17. **Link-building assistant:**
    - Maintain a checklist of relevant directories and launch sites per product.
    - Monitor Featured, Source of Sources and Help a B2B Writer queries matched to the founder's expertise.
    - Draft responses and outreach. **The human sends**, with no auto-submitted forms or auto-sent emails.
18. **Expectation setting in the UI:** show that SEO takes 6–12+ months and that only about 2–6% of new pages reach the top 10 within a year (Ahrefs, 2025). Route early validation to non-SEO channels.
19. A **policy-watch feed:** monitor Google Search Status Dashboard updates. When a core or spam update lands, show per-product traffic changes so problems are spotted early.
