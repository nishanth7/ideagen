# Distribution and Customer-Acquisition Channels for Solo Micro-SaaS Founders Who Are Not Good at Marketing

Research date: 2 December 2026. Method note: about 20 searches and fetches. Primary sources fetched in full: the Show HN rules page and Barn2's October 2026 Shopify App Store analysis. Most other figures come from search-result summaries of founder posts and vendor blogs. These are self-reported or promotional unless marked otherwise, so treat them as directional. Data older than 2025 is flagged with its year.

---

## Overall ranking: which channels suit a non-marketer solo founder (effectiveness, effort, automatability, risk)

### Takeaway
The channels that work best without marketing skill share three traits. Buyers already search there (app marketplaces, Chrome Web Store, directories and comparison sites), discovery depends on product and listing quality rather than persuasion, and the work repeats per product (listings, free tools, directory submissions). Community posting and launch platforms are high-variance spikes and the riskiest to automate. Cold email works for B2B but is now a deliverability-engineering problem with legal exposure.

### Cited Findings
- On the Shopify App Store, nearly all search terms that brought merchants to a 2025 app were variations of the brand name. App age was the strongest predictor of revenue, then review count, and star rating had no correlation with revenue. Marketplace discovery therefore compounds slowly and rewards persistence more than marketing flair — [Barn2, Oct 2026](https://barn2.com/blog/shopify-app-store-saturation/)
- Founders report that the apps that kept selling after a launch were the ones that showed up in search results, community discussions and word of mouth, not the launch-day spike — [Indie Hackers PH results thread](https://www.indiehackers.com/post/launched-on-product-hunt-yesterday-honest-results-and-brutal-conclusions-bfda2bd1f0); [DEV PH playbook](https://dev.to/insightlab/the-product-hunt-playbook-turning-a-one-day-launch-into-months-of-growth-for-bootstrapped-saas-1hl3)
- Rob Walling (MicroConf/TinySeed) recommends leaning on the "boring" marketing channels inside a niche rather than relying on social media posts. He also notes that most channels (paid, SEO, lead magnets, affiliates) work but each eventually stops scaling — [Startups For the Rest of Us ep. 802](https://www.startupsfortherestofus.com/episodes/episode-802-marketing-not-scaling-where-to-publish-content-and-more-listener-questions-a-rob-solo-adventure); [BetterLaunch Walling playbook](https://www.betterlaunch.co/playbooks/episodes/rob-walling-stairstep)
- A July 2026 Indie Hackers analysis of 6,837 launches across 12 launch platforms found a median of 3 upvotes — [Indie Hackers](https://www.indiehackers.com/post/the-median-indie-launch-last-week-got-3-upvotes-d1c2406a1f)

### Inferences
Synthesized ranking for a solo, near-zero-budget non-marketer. Scores are my judgment from the evidence in the sections below.

| Rank | Channel | Effectiveness for solo non-marketer | Effort | Automatability | Risk |
|---|---|---|---|---|---|
| 1 | Marketplace-first (Shopify, Chrome Web Store, Atlassian, monday.com, WordPress etc.) | High, compounding; built-in buyer intent | High upfront (platform review, platform-specific build), low ongoing | Medium-high (listing copy, screenshots, keyword research, review requests) | Platform dependency, rev-share changes, saturation |
| 2 | Free tools / engineering-as-marketing (calculators, generators, graders, extensions) | Medium-high, compounding through SEO | Medium (build once) | High (the factory can generate them per idea) | Low; thin, spammy pages may be ignored by search engines |
| 3 | Directories and comparison sites (AlternativeTo, SaaSHub, Uneed, Fazier, niche "AI tool" lists) | Low-medium traffic; useful backlinks and long-tail discovery | Low | High (semi-automated submission, human confirms) | Low; some are paid or slow-queue |
| 4 | Answer-the-question community replies (Reddit, StackExchange, niche forums) | Medium (high intent) | Medium, ongoing | Low-medium (detect threads and draft replies; a human must post) | High: bans and reputation damage if automated or promotional |
| 5 | Show HN / Product Hunt / Indie Hackers launches | Spiky; usually small for first-time founders | Medium per launch | Low (prep can be automated; posting and replies must be human) | Medium: HN removes landing or signup pages and penalizes voting rings |
| 6 | Cold email (B2B) | Medium-high for B2B with a clear ICP | Medium-high (infrastructure plus list quality) | High for drafting, low for safe sending at scale | High: deliverability, CAN-SPAM, CASL and GDPR exposure |
| 7 | Small paid tests (Reddit, Google) | Validation only | Low | High | Money loss; low conversion |
| 8 | Newsletter sponsorships | Variable; small niche lists can be cheap per click | Low | Medium | Money loss |
| 9 | Building in public on X/LinkedIn | Very high for the few who break through; most get almost no reach | Very high, ongoing for years | Low; must be authentic | Time sink |

### Gaps
- No independent, cross-channel dataset ranks acquisition channels for solo founders. The ranking above is a synthesis of anecdotes plus the one rigorous marketplace dataset (Barn2).

---

## Marketplace-first distribution (Shopify, Chrome Web Store, WordPress, Slack, Notion, Figma, Atlassian, HubSpot, Zapier, GPT Store / MCP directories, AppSource)

### Takeaway
Marketplaces are the strongest documented option for non-marketers, because buyers arrive with intent and the platform supplies trust and billing. Revenue is extremely concentrated, though, and new apps start very small. In Barn2's Shopify data the youngest fifth of apps averaged about $190/month, against about $19,100/month for the oldest fifth. Treat a marketplace as a multi-year compounding asset, not a quick launch channel. MCP and GPT-style directories give discovery but, so far, very little revenue.

### Cited Findings
**Shopify App Store (best data available)**
- Barn2's analysis of listings collected on 7 Sept 2026, with Store Leads and HTTP Archive data:
  - Concentration: the 16 largest apps take 40.6% of revenue across the 1,675 apps with full pricing, the top 83 take 72.2%, and half of all apps share 0.6%.
  - Median app: about $2,500–$5,200/month before Shopify's cut. The largest app earns about $9M/month. Barn2 says the estimates could be off by up to 2x.
  - By age: the youngest fifth of apps average about $190/month and the oldest fifth about $19,100/month. Age is the strongest predictor of revenue, then review count. Star rating showed no correlation.
  - Saturation: apps per 1,000 Shopify shops rose from 5.5 (July 2023) to 8.8 (2026). App count grows more than 28% a year while shop growth has slowed to 10–14% a year.
  - Churn: a typical app loses about 4 shops for every 10 it gains each year.
  - Barn2's own app: reaching "Built for Shopify" took about 6 months and 1,000 free users. It had 10 reviews, against 411–4,434 for the competitors shown beside it.
  - For-sale listings: 4 of the 28 reviewed quoted an ARR more than 25% above the reported figure, and none separated new-customer revenue.
  - Source: [Barn2, 19 Oct 2026](https://barn2.com/blog/shopify-app-store-saturation/)
- Conflict on total app count: the Barn2 fetch summary reported 4,438 apps (2,113 measurable), while BigIdeasDB counts 21,509 public apps as of May 2026. The Barn2 figure may refer to a measured subset; verify before quoting. — [Barn2](https://barn2.com/blog/shopify-app-store-saturation/); [BigIdeasDB](https://bigideasdb.com/how-to-sell-a-shopify-app)
- 2026 acquisition listings for Shopify app businesses show median trailing revenue of $85,000 and a median profit margin of 85.4% — [BigIdeasDB](https://bigideasdb.com/how-to-sell-a-shopify-app)
- Documented solo and two-person Shopify apps cluster in the $2K–$20K MRR band. The source warns that MRR is not profit — [AdsX, 2026](https://adsx.com/blog/how-much-shopify-app-developers-make)
- Revenue share: from 1 Jan 2025, eligible developers pay 0% on the first $1M and 15% above it, per secondary sources. These sources disagree on whether the $1M is annual or lifetime, so check Shopify's partner terms — [AdsX](https://adsx.com/blog/how-much-shopify-app-developers-make)
- Solo outliers (self-reported):
  - Björn Forsberg: about $100K/month from 4 apps (relayed from a tweet) — [Indie Hackers](https://www.indiehackers.com/post/100k-mo-from-4-shopify-apps-solo-not-me-9ab6034f5c); journey to $300K profit — [Justin Jackson](https://justinjackson.ca/how-to-build-a-shopify-app)
  - Kaching Appz (Erikas Mališauskas): ex-freelancer at about $100K/month — [Starter Story via Goodreads blog](https://www.goodreads.com/author_blog_posts/25605328-former-freelancer-earning-100k-month-with-this-app)

**Chrome Web Store**
- Superpower ChatGPT: a solo developer kept the extension free for 9 months to build trust and distribution and reached 5-figure MRR. The founder also had a 350K+ newsletter, so the growth was not marketing-free — [Indie Hackers](https://www.indiehackers.com/post/building-a-free-chrome-extension-in-3-days-and-turning-it-into-a-5-figure-mrr-ecosystem-3rIbjigZxiFsrgqJjJYp)
- Tailscan: built in one week. About $30K/year recurring plus $23K one-off, priced at $79/year or $249 lifetime — [Starter Story via Goodreads blog](https://www.goodreads.com/author_blog_posts/24420358-53-000-from-his-1-week-chrome-extension?tab=author)
- CSS Scan: over $100K from one browser extension (AMA, older and undated) — [Indie Hackers](https://www.indiehackers.com/post/i-made-over-100-000-with-a-browser-extension-css-scan-ama-04f2bde465)
- Store search: extension write-ups say growth depends on naming the extension after high-volume search terms and earning good store reviews, which is store SEO rather than outbound marketing. Local-only extensions have almost no server costs — [DEV, Rick Blyth](https://dev.to/rickblyth/how-much-money-i-made-developing-chrome-extensions-2ecn); [DEV, 17 extensions](https://dev.to/ktg0215/i-built-17-chrome-extensions-as-a-solo-developer-heres-what-i-learned-22h0)

**Atlassian Marketplace**
- Lifetime paid-app sales across all hosting types have passed $7B. This is customer spend, not partner payout — [Atlassian](https://www.atlassian.com/blog/teamwork/atlassian-marketplace-7-billion)
- The Forge app revenue share rises from 15% to 16% on 1 Apr 2026 and to 17% on 1 Oct 2026 — [Atlassian developer blog](https://www.atlassian.com/blog/developer/extended-timelines-for-marketplace-revenue-share-changes)
- A community post reports 0% revenue share for eligible Forge apps up to $1M lifetime revenue, counted per partner company rather than per app (secondary; verify) — [Atlassian Community](https://community.atlassian.com/forums/App-Central-discussions/Atlassian-s-2026-Revenue-Share-Update/td-p/3064060)

**monday.com marketplace (portfolio model)**
- Rob Walling interviewed Snir Alayof about a stair-step approach: a portfolio of micro-SaaS apps built for the monday.com marketplace, using communities and marketplaces people already use instead of starting from zero (from a search snippet of show notes) — [Startups For the Rest of Us, marketing channels tag](https://www.startupsfortherestofus.com/tag/marketing-channels)

**MCP servers and AI-agent directories (2026)**
- About 15,000 MCP servers and about 97M monthly SDK downloads, but almost no one is getting paid — [DEV](https://dev.to/t49qnsx7qtkpanks/15000-mcp-servers-97m-monthly-downloads-and-almost-no-one-getting-paid-4g7b)
- Fewer than 5% of 11,000+ servers are monetized — [DEV](https://dev.to/_0ab26c58dc71f018dd7c3e/the-mcp-server-gold-rush-97m-downloadsmonth-less-than-5-monetized-2eh6)
- Free directories (Smithery, Glama, PulseMCP, mcp.so, the official MCP servers repo) are discovery-only and do not pay. Paid marketplaces include Apify (per-event pricing, "36K+ monthly developers"), MCPize (85% share to developer) and Agent Bazaar (18% fee) — [Apify](https://apify.com/mcp/developers); [DEV state of MCP monetization](https://dev.to/kirothebot/the-state-of-mcp-monetization-in-2026-where-builders-actually-get-paid-34k9)
- Apify reportedly paid more than $560K to developers in September 2025 (secondhand) — [DEV](https://dev.to/kirothebot/the-state-of-mcp-monetization-in-2026-where-builders-actually-get-paid-34k9)
- A broad marketplace where independent MCP publishers earn meaningful revenue is "not yet visible at scale" — [SignalCensus](https://signalcensus.pages.dev/articles/mcp-server-marketplace-economics-2026)

### Inferences
- Marketplace-first suits this founder best, but the factory should pick niches where an existing marketplace has buyer intent and weak incumbents. Pain points that read "I wish Shopify/Jira/Notion did X" are ideal.
- Because age and review count drive revenue and ratings do not, the factory needs to start marketplace clocks early and automate review-request flows. Expect 6–12 months before meaningful revenue.
- Concentration is extreme: half of Shopify apps share 0.6% of revenue. Portfolio breadth across many small apps on several marketplaces is a rational hedge, and it matches the "factory" model.
- MCP and GPT directories are cheap to list in and may matter for AI-agent discovery. Treat them as a top-of-funnel and backlink channel, not a revenue channel, until paid marketplaces mature.

### Gaps
- No verified 2025–2026 official stats were found for Chrome Web Store revenue, WordPress.org plugins, Slack, Notion, Figma, HubSpot, Zapier, Microsoft AppSource or the GPT Store. The search on GPT Store economics returned nothing usable.
- Shopify's exact revenue-share terms (annual vs lifetime $1M) were not verified against Shopify's own partner terms.
- No independent dataset on median solo-developer income per marketplace.

---

## Community-led distribution (Reddit, Hacker News / Show HN, Indie Hackers, niche forums, Discord/Slack)

### Takeaway
Communities give high-intent early users, but rules are strict, enforcement looks at overall account behavior, and automated or AI posting is the fastest route to bans. The approach that survives is a real account answering questions helpfully and mentioning the product only where relevant and allowed. Show HN rules exclude landing pages and signup pages, so pre-launch waitlist pages do not qualify.

### Cited Findings
**Hacker News**
- Official Show HN rules:
  - Qualifies: something people can run or hold, that is non-trivial, that you worked on personally, and that is easy to try without signups or emails.
  - Excluded: landing pages and fundraisers ("Don't post landing pages or fundraisers"), sign-up pages, blog posts and lists, routine updates, and quickly generated one-offs that "anybody can do" now.
  - Voting: "Please don't ask friends to upvote or comment. That's not ok on HN."
  - Source: [HN Show HN rules](https://news.ycombinator.com/showhn.html)
- Claims not found on the Show HN page:
  - The 2026 HN guidelines reportedly ban AI-generated or AI-edited comments. The Show HN page itself does not mention this; check the main guidelines — [daily.dev](https://business.daily.dev/resources/hacker-news-marketing-developer-tools-show-hn-launch-day-sustained-coverage/)
  - In April 2026 a solo founder's Show HN from a zero-karma account was auto-removed within minutes (secondhand) — [daily.dev](https://business.daily.dev/resources/hacker-news-marketing-developer-tools-show-hn-launch-day-sustained-coverage/)
- Score benchmarks: the median Show HN scores 2 points, and 50 points is roughly the top 6% — [daily.dev](https://business.daily.dev/resources/hacker-news-marketing-developer-tools-show-hn-launch-day-sustained-coverage/)
- Traffic examples:
  - Oct 2025: a founder's second Show HN reached the front page and brought about 6K page views and 500+ unique visitors. The first attempt was buried, and the founder credits a more concrete title. Traffic followed a 24h spike, a decline and a long tail — [Indie Hackers postmortem](https://www.indiehackers.com/post/front-page-of-hn-the-full-postmortem-traffic-lessons-surprises-cbe9e0a7f6)
  - Front-page benchmarks conflict: "~500–2,000 visits in 24h" for a dev tool versus "5,000–30,000 uniques". Neither cites a dataset — [DEV whoffagents](https://dev.to/whoffagents/how-to-launch-on-show-hn-what-actually-works-fel); [DEV iris1031](https://dev.to/iris1031/how-to-launch-on-hacker-news-the-show-hn-guide-real-data-461e)
  - Recommended title format: "Show HN: [what it is] – [one specific differentiator]", without hype words — same sources
  - Marc Lou has a documented case of 25,000 visitors from HN (paywalled article) — [Level Up Coding](https://levelup.gitconnected.com/how-to-get-25-000-visitors-from-hacker-news-solo-founder-marc-lous-exact-formula-17cd13ce8376)

**Reddit**
- Who sets the rules: Reddit's site-wide rules set no fixed self-promotion ratio. Each subreddit's sidebar rules govern, and those are stricter than site-wide rules, never looser. Some subreddits allow promotion only on set days, others ban it — [Redship 2026 guide](https://redship.io/blog/reddit-self-promotion-rules-2026)
- The "90/10 rule" (at most 10% self-promotional content) is described variously as official early guidance or an unofficial norm, and its status is disputed — [Gleam](https://gleam.io/faq/marketing-and-growth-strategies/promotion/reddit-90-10-rule-explained); [Alex Berman](https://alexberman.com/reddit-self-promotion-guidelines)
- How enforcement works: moderators now judge accounts on overall behavior rather than a percentage. Common triggers are the same product pushed across several subreddits at once (flagged as coordinated spam) and duplicate copy-pasted comments — [Redship](https://redship.io/blog/reddit-self-promotion-rules-2026)
- Reddit's spam policy reportedly asks accounts that mostly post links to their own business to post less or to buy Reddit ads instead. I could not fetch the primary page (HTTP 403), so this comes from secondary summaries — [Shopify Reddit marketing guide](https://www.shopify.com/blog/reddit-marketing)
- A vendor claims Reddit's stricter 2025 spam detection removed about 70% of automated posting accounts (unverified vendor claim) — [Redship](https://redship.io/learn/how-to-avoid-getting-banned-marketing-reddit)
- Ban case study: a founder lost 4 accounts before finding a working approach — [Indie Hackers](https://www.indiehackers.com/post/i-got-4-reddit-accounts-banned-before-i-figured-this-out-c223ec73d6)

### Inferences
- The factory already mines Reddit, HN and StackExchange for pain points. The same pipeline can surface live threads where someone asks for a solution. That is the highest-value, lowest-risk community action: a human posts a genuinely helpful answer and discloses the product only if it fits and the rules allow.
- Never auto-post. Detection keys on cross-posting, duplicate text and link-heavy history, which are exactly the signatures of automation. One account per human, aged and with genuine non-promotional activity.
- Waitlist landing pages cannot go on Show HN. Use Show HN only once a product is usable without signup, for example a free tool.
- The factory's per-idea subdomain landing pages are especially exposed: Reddit and HN users and moderators react badly to many near-identical promotional pages from one founder.

### Gaps
- Could not retrieve Reddit's primary spam and self-promotion help pages (403), or any official Reddit statement on AI-generated posts.
- No data on Discord or Slack community rules beyond the general advice to follow each server's own rules. Not researched due to tool budget.
- Indie Hackers launch results are referenced ([IH post](https://www.indiehackers.com/post/results-from-launching-on-indie-hackers-360542f7cb)) but the numbers were not retrieved.

---

## Launch platforms and directories (Product Hunt, BetaList, Uneed, Peerlist, AlternativeTo, SaaSHub, There's An AI For That, etc.)

### Takeaway
Launches give one short spike that is usually small for founders without an audience. Typical outcomes run from tens to a few thousand visits and often zero paying users. Their durable value is backlinks and long-tail listing pages on comparison sites (AlternativeTo, SaaSHub). That is cheap and largely automatable, but should not be expected to drive growth by itself.

### Cited Findings
- Product Hunt traffic:
  - Featured products had a median of about 3,500 visitors and top launches reached 15,000+. These are internal 2024 figures relayed secondhand and unverified — [DEV PH playbook](https://dev.to/insightlab/the-product-hunt-playbook-turning-a-one-day-launch-into-months-of-growth-for-bootstrapped-saas-1hl3)
  - Strong outlier: 1,800 upvotes, 20K visits, 125 sales and $9,220 in a week (undated, self-reported) — [Indie Hackers](https://www.indiehackers.com/post/what-results-can-you-expect-from-product-hunt-launch-f80d1b139d)
  - Weak: a launch at 21 points (#31) brought 4 installs, 0 paying subscribers and no measurable traffic spike — [Indie Hackers](https://www.indiehackers.com/post/launched-on-product-hunt-yesterday-honest-results-and-brutal-conclusions-bfda2bd1f0)
  - A #3 Product of the Day earned $543 — [Product Hunt forum](https://www.producthunt.com/p/indiemerger/we-placed-3rd-on-product-hunt-and-earned-543)
  - Zero-audience launches are common: a Sunday launch with no email list got 0 votes and was not featured — [Indie Hackers](https://www.indiehackers.com/post/what-worked-and-what-didnt-sunday-ph-launch-with-zero-email-list-0-votes-not-featured-7a29fddbb6)
  - Aggregate statistics compilation (2026) — [Shno](https://www.shno.co/marketing-statistics/product-hunt-launch-statistics)
- BetaList:
  - Now reportedly requires payment for all submissions. Sources disagree; check its FAQ — [OrangeBot 2026](https://orangebot.ai/blog/betalist-alternatives-2026)
  - Reported results: one founder got 191 new users and 23 trial signups — [Product Hunt discussion](https://www.producthunt.com/discussions/our-experience-launching-a-saas-product-on-betalist); another reported 246 waitlist signups in 3 weeks — [OrangeBot](https://orangebot.ai/blog/betalist-alternatives-2026)
- Uneed: the free tier waits at least 50 days; reported traffic about 91K visits/month, DA 59 — [OrangeBot](https://orangebot.ai/blog/betalist-alternatives-2026); [Indie Hackers](https://www.indiehackers.com/post/9-product-hunt-alternatives-to-launch-your-saas-e6af4e7413)
- Peerlist Launchpad:
  - Free, with new launches listed every Monday. Reported traffic about 199K visits/month, DA 64 — [Peerlist article](https://peerlist.io/praneetbrar/articles/the-ultimate-list-of-startup-launch-platforms-in-2026); [Indie Hackers](https://www.indiehackers.com/post/9-product-hunt-alternatives-to-launch-your-saas-e6af4e7413)
  - One maker's launch got 11 visits and 0 signups — [Peerlist article](https://peerlist.io/praneetbrar/articles/10-best-startup-launch-platforms-in-2026-where-should-you-la)
- Long-tail and backlinks:
  - AlternativeTo, SaaSHub and Launching Next are recommended for "being found six months from now" through pages that rank for your category — [We Are Founders 2026](https://www.wearefounders.uk/where-to-launch-your-startup-besides-product-hunt/)
  - Domain ratings: Fazier 83, Startup Fame 83, Twelve Tools 82, SaaSHub 81, Indie Hackers 81, AlternativeTo 80. All pass dofollow links except AlternativeTo — [OrangeBot](https://orangebot.ai/blog/betalist-alternatives-2026)
  - Founders advise UTM-tagging every directory link to see which ones produce signups — same source

### Inferences
- For a waitlist-stage factory, BetaList (if the cost is acceptable) is the one directory explicitly aimed at pre-launch waitlists. Comparison directories pay off once a product exists.
- Directory submission is the most "systematizable" channel: a canonical listing profile per product (name, tagline, description, category, screenshots, logo, pricing) can be generated once and adapted per site. A human should approve and submit, since many sites have captchas and terms.
- Do not invest effort in Product Hunt for every idea. Reserve it for products with a usable free tier and an existing small audience.

### Gaps
- No usable 2025–2026 traffic data for There's An AI For That, Futurepedia or other AI-tool directories, or for AlternativeTo and SaaSHub referral volume.
- The "1,000 PH launches analysed" post ([Product Hunt](https://www.producthunt.com/p/rankfender/we-tracked-1-000-product-hunt-launches-here-s-what-the-top-10-did-differently)) was not retrieved.

---

## Cold outreach (email and LinkedIn) for B2B micro-SaaS

### Takeaway
Cold email remains legal in the US with opt-out, and in the EU/UK under documented legitimate interest. Canada needs consent. In practice it is now an infrastructure discipline: secondary domains, warm-up, low volume per inbox, SPF/DKIM/DMARC, one-click unsubscribe, and spam complaints under 0.1%. LinkedIn automation carries high account-ban risk, and major automation vendors have been removed from LinkedIn. AI can safely research and draft; sending should be low-volume, rate-limited and human-approved.

### Cited Findings
- Google sender guidelines: keep user-reported spam rates below 0.1% and never let them reach 0.3%. Since June 2024, bulk senders above 0.3% are ineligible for mitigation. Bulk-sender status starts at 5,000+ messages a day to Gmail, and bulk senders need SPF, DKIM and DMARC plus one-click unsubscribe (2024 rules, still in force) — [Google Email sender guidelines FAQ](https://support.google.com/mail/answer/14229414); [AWS overview](https://aws.amazon.com/blogs/messaging-and-targeting/an-overview-of-bulk-sender-changes-at-yahoo-gmail/)
- Yahoo's Marcel Becker called 0.3% "generous" and said below 0.1% (1 in 1,000 marked as spam) is the mark of a healthy sender — [Mailgun interview](https://mailgun.com/blog/deliverability/yahoo-requirement-insights-with-marcel-becker)
- Vendor best practices (2026), which vary:
  - Never send cold email from the primary domain; use secondary domains — [PowerDMARC](https://powerdmarc.com/cold-email-best-practices/); [Salesforge](https://www.salesforge.ai/blog/cold-email-best-practices)
  - Warm up new inboxes for 14–21 days, or 4–6 weeks starting at 5–10 emails a day — [Prospeo](https://prospeo.io/s/cold-email-checklist)
  - Per-inbox daily caps: 10–15, 20–25, or never more than 50, depending on the vendor — [Prospeo](https://prospeo.io/s/cold-emailing-best-practices); [Woobox](https://woobox.com/articles/cold-email-best-practices)
- Law:
  - CAN-SPAM (US) allows cold B2B email if the sender is identified, a physical address is included, and unsubscribes are honored within 10 business days. Per-email penalty figures conflict ($51,744 vs $53,088) — [Mailshake 2026](https://mailshake.com/?p=18047); [FirstSales](https://firstsales.io/masterclass/compliance-legal-requirements)
  - CASL (Canada) requires express or implied consent. Implied consent can arise when a business address is published and the message fits the recipient's role; document the source. Fines reach up to $10M — same sources
  - GDPR (EU/UK) relies on Art. 6(1)(f) legitimate interest with a documented balancing test. Fines reach up to 4% of global revenue or €20M — [Getsales](https://getsales.io/blog/what-are-the-legal-implications-of-using-linkedin-automation-tools-and-data-privacy/); [Salesforge](https://www.salesforge.ai/blog/is-linkedin-automation-illegal)
- LinkedIn:
  - Automation breaches LinkedIn's terms of service, which is a civil and contract risk, not a criminal one. A vendor describes three enforcement tiers: feature disable (1–24h), lock (3–14 days, about 89% recover) and permanent ban (under 15% recover). These figures are vendor-sourced — [DEV dspv 2026](https://dev.to/dspv/linkedin-automation-is-it-legal-terms-of-service-explained-2026-46e1)
  - Apollo, Seamless.ai, Evaboot, LGM and HeyReach were all reportedly removed from LinkedIn within a 12-month window — [DesignRush](https://news.designrush.com/linkedin-automation-changes-b2b-outreach)

### Inferences
- For a factory, cold email fits B2B ideas where the waitlist page names a specific role (for example "Jira admins at 50–500-person companies"). The factory can build the ICP and prospect list from public sources, draft personalized emails that reference the prospect's actual pain, and queue them. A human approves each batch, and sending runs from a warmed secondary domain at no more than about 20–30 emails per inbox per day.
- Prefer people who publicly described the pain (forum posts, GitHub issues) over purchased lists. Relevance is higher and complaint risk lower, though GDPR and CASL still apply.
- Avoid LinkedIn automation entirely. Use LinkedIn manually, if at all.

### Gaps
- No independent 2025–2026 benchmark for cold-email reply rates was retrieved; vendor "16.5M emails studied" claims were not fetched.
- Microsoft/Outlook sender requirements were mentioned only secondhand.

---

## Building in public on X / LinkedIn

### Takeaway
Building in public works spectacularly for a few founders (Marc Lou, Tony Dinh, Pieter Levels), but only after years of daily posting. Their products ride on audiences of 100K+. Typical non-marketers report tiny reach. This is the worst effort-to-result channel for a non-marketer, and audiences notice inauthentic automation.

### Cited Findings
- Marc Lou had about 200K–215K X followers by 2025, plus 133K+ YouTube and 42K+ newsletter subscribers. He promotes through his personal account rather than product accounts. ShipFast revenue estimates conflict: over $100K/month by end-2024 vs about $50K/month — [Stormy AI](https://stormy.ai/blog/shipfast-guide-building-in-public-distribution)
- Tony Dinh started with about 100 followers in 2021 and grew past 180K. He posted revenue updates, screenshots, decisions and failures. TypingMind made $1K on day one and $22K in its first week. His portfolio is estimated at about $45K MRR — [Supabird](https://supabird.io/articles/from-100-to-180k-followers-tony-dinh-s-twitter-x-growth-tactics-that-still-work-in-2026); [Indie Hackers](https://www.indiehackers.com/post/how-tony-dinh-became-famous-on-twitter-2917459976)
- A typical counter-example: a solo founder who built in public for 3 months gained 47 followers — [DEV](https://dev.to/jackbuilds/i-built-in-public-for-3-months-and-got-47-followers-heres-what-actually-works-for-solo-4n07)
- An app built in 24 hours made $20,378 the next day. The write-up stresses that the founder's pre-existing audience is "the part nobody screenshots" — [DEV](https://dev.to/promptway/he-built-an-app-in-24-hours-and-made-20378-the-next-day-heres-the-part-nobody-screenshots-5gep)

### Inferences
- For this founder, keep building in public minimal: weekly factory metrics posts, drafted by the app from real data and edited and posted by the human. Treat it as a long-term option, not a primary channel.
- The factory's own story ("an AI factory that finds pain points and ships micro-SaaS") is itself content-worthy and may earn more attention than any single product.

### Gaps
- No quantitative study of time cost versus outcomes for building in public. Time-cost figures were not found.

---

## Partnerships, integrations, affiliates, newsletter sponsorships, and portfolio cross-promotion

### Takeaway
Integrations and marketplace listings are the most reliable "partnership" for a solo founder. Small niche newsletter sponsorships can deliver cheap clicks (about $0.35–$0.52 CPC in anecdotes), while large general lists cost more and often convert poorly. Affiliate programs are endorsed at MicroConf but need an established product. Cross-promotion within a portfolio is free and fully automatable.

### Cited Findings
- Newsletter sponsorships:
  - Indie Hackers newsletter (2023 data): 165K subscribers, 40% open rate, 1.4% click rate, about $1,000–$1,250 per slot, about $2 per click by one estimate. Another advertiser got 0 booked calls — [Indie Hackers ad page](https://www.indiehackers.com/product/indie-hackers/promote-your-business-to-80-000-entrepreneurs--NWAAyRCgiBFt2kn1uWn); [IH post](https://www.indiehackers.com/post/i-tried-sponsoring-the-indie-hacker-newsletter-did-it-pay-off-0ef4eda9df)
  - A dev-tool sponsorship on a list of about 15K cost $150 for 420 clicks ($0.35 CPC) and 16 sales — [DEV rafsilva85](https://dev.to/rafsilva85/how-newsletter-sponsorship-drove-sales-for-my-developer-tool-side-project-3fj4)
  - Another maker got 150 clicks at $0.52 CPC — [IH Mixo](https://www.indiehackers.com/product/mixo/this-is-what-200-of-newsletter-ads-gets-you--NCTXJbqJbQTxxrqqkxH)
  - Further spend data: [IH $2,000 spent](https://www.indiehackers.com/post/ive-spent-2-000-sponsoring-newsletters-and-here-s-what-i-ve-learned-so-far-085a751fc4); [IH $8,521 spent](https://www.indiehackers.com/post/newsletter-advertising-8-521-spent-heres-what-i-learned-35af080579)
  - PostHog's handbook (2025) says it stopped paid placements because the cost per conversion was too high — [PostHog handbook](https://posthog.com/handbook/content/newsletter-ads)
- Affiliate programs were a highlighted talk topic at MicroConf Europe 2025. Walling has an affiliate-marketing background but lists affiliates among channels that stop scaling — [SFTRO ep. 803](https://www.startupsfortherestofus.com/episodes/episode-803-8-key-takeaways-from-microconf-europe-2025); [SFTRO ep. 802](https://www.startupsfortherestofus.com/episodes/episode-802-marketing-not-scaling-where-to-publish-content-and-more-listener-questions-a-rob-solo-adventure)
- The monday.com marketplace stair-step portfolio (above) is an example of an integration as partnership — [SFTRO](https://www.startupsfortherestofus.com/tag/marketing-channels)
- Tony Dinh runs a multi-product portfolio (TypingMind, DevUtils, Black Magic) through a single personal audience, a form of cross-promotion — [Supabird](https://supabird.io/articles/from-100-to-180k-followers-tony-dinh-s-twitter-x-growth-tactics-that-still-work-in-2026)

### Inferences
- Portfolio cross-promotion is built into the factory model. Every waitlist page and product can show "other tools from this maker", share a single newsletter list segmented by interest, and offer bundles. Similarly, the Chrome extension ecosystem in the Superpower ChatGPT case grew from one free product.
- For newsletter tests, target niche lists of 5K–30K subscribers where a slot costs $50–$200, track with UTMs, and judge on cost per waitlist signup.
- An affiliate program (for example via the payment provider's affiliate tooling) only after a product has revenue and retention; not useful at waitlist stage.

### Gaps
- No primary data on affiliate program results for micro-SaaS (commission rates, share of revenue from affiliates).
- No data on integration-partner co-marketing (Zapier, HubSpot partner programs) for tiny vendors.

---

## Free tools / engineering-as-marketing

### Takeaway
Free tools (graders, calculators, generators, small extensions) are the channel most often recommended to founders who "hate marketing". They compound through SEO and can feed a paid product. Hard before-and-after conversion data is scarce; evidence is mostly famous examples plus indie anecdotes.

### Cited Findings
- MicroConf frames engineering-as-marketing as SaaS founders building tools that sell the core product — [MicroConf](https://microconf.com/latest/engineering-as-marketing)
- Classic examples:
  - HubSpot Website Grader is the textbook case: a free tool that scores a site and maps directly to HubSpot's product. Wix's business-name generator and Shutterfly's hashtag generator are cited too — [Stackmatix](https://www.stackmatix.com/blog/engineering-as-marketing-for-startups)
  - Userpilot uses a free NPS calculator — [Userpilot](https://userpilot.com/blog/?p=13936)
  - Clearbit built free tools to engage developers (older, pre-2020) — [Clearbit](https://clearbit.com/blog/how-were-using-free-tools-to-engage-developers)
- Indie anecdotes:
  - A founder reached 1K registered users through engineering-as-marketing — [Indie Hackers](https://www.indiehackers.com/post/hitting-1k-registered-user-with-engineering-as-marketing-358f62aaac)
  - Another post argues it is "incredibly effective" for founders who hate marketing — [Indie Hackers](https://www.indiehackers.com/post/hate-marketing-love-building-engineering-as-marketing-is-an-incredibly-effective-way-to-get-users-for-your-startup-fc2b8b53ee)
  - A free tool reportedly drew signups through "straight SEO, no promotion required" — [HubSpot blog via search snippet](https://blog.hubspot.com/marketing/free-saas-mini-tool-marketing)
- 2026 discussion of the "side-tool growth model" — [Product Hunt forum](https://www.producthunt.com/p/general/testing-the-side-tool-growth-model-in-2026)
- Metrics to track: tool uses, signups or submissions, activation of those users, and influenced pipeline — [Stackmatix](https://www.stackmatix.com/blog/engineering-as-marketing-for-startups)
- Free-first Chrome extension leading to a paid ecosystem: Superpower ChatGPT, free for 9 months then 5-figure MRR — [Indie Hackers](https://www.indiehackers.com/post/building-a-free-chrome-extension-in-3-days-and-turning-it-into-a-5-figure-mrr-ecosystem-3rIbjigZxiFsrgqJjJYp)

### Inferences
- This is the channel the factory is best placed to exploit. For each validated pain point, it can generate a single-purpose free tool on the idea's subdomain (calculator, checker, template generator, converter) that solves a slice of the pain and captures the waitlist email. That also makes the page eligible for Show HN, since it can be tried without signup.
- Risk: mass-produced, near-duplicate tool pages may be treated as low-quality by search engines. Each tool needs real utility and unique content. This was not verified with search-engine policy sources in this session.

### Gaps
- No rigorous case study with signup and conversion numbers for a micro-SaaS calculator or generator was found.
- AI-search optimization (being cited by LLM answer engines) was not covered by sources in this session.

---

## Small paid tests (Google, Meta, Reddit ads) for validation

### Takeaway
Paid ads are a validation instrument, not a growth channel, at near-zero budget. Reddit clicks for SaaS are cheaper than Google search (roughly $0.50–$8 vs $5–$40+), but conversion can be poor; PostHog saw $50–$90 per signup on Reddit. A $50–$300 test per idea can measure waitlist conversion intent.

### Cited Findings
- Reddit CPC estimates for B2B/SaaS: $0.50–$2.00 in one source, $3–$5 for competitive categories in another, and $4–$8 for professional subreddits in a 2025 agency guide — [Stackmatix Reddit ads cost 2026](https://stackmatix.com/blog/reddit-ads-cost-guide-2026); [Dataslayer 2025](https://www.dataslayer.ai/blog/reddit-ads-in-2025-complete-guide-for-marketers); [WordStream](https://www.wordstream.com/blog/reddit-advertising-cost)
- Google Search CPC for competitive SaaS keywords: $8–$40+ in one source, $5–$30+ in another — [Stackmatix Reddit vs Google](https://www.stackmatix.com/blog/reddit-ads-vs-google-ads); [iMark](https://www.imarkinfotech.com/reddit-vs-google-ads-where-niche-traffic-costs-less/)
- Reddit's minimum daily spend is $5 — [Stackmatix](https://stackmatix.com/blog/reddit-ads-cost-guide-2026)
- Reddit benchmark data is scarce: only a couple of firms published dedicated reports as of 2026 — [Stackmatix review](https://www.stackmatix.com/blog/reddit-ads-review)
- PostHog (2025): Reddit ad CPCs were similar to Meta's but converted much worse, at $50–$90 per signup — [PostHog handbook](https://posthog.com/handbook/content/newsletter-ads)
- Statista tracks Reddit CPC by format for 2025 (paywalled) — [Statista](https://statista.com/statistics/1619531/cpc-reddit-worldwide/)

### Inferences
- Use ads to compare ideas: the same budget (for example $5/day for 7–10 days) on each idea's waitlist page, measuring cost per waitlist signup. Long-tail Google keywords that match the exact pain phrasing mined from forums will cost far less than head SaaS terms.
- Waitlist signups from paid traffic are weaker evidence than signups from organic, high-intent channels. Weight them accordingly.

### Gaps
- No verified 2025–2026 Meta ads CPC data for SaaS; no data on Google Ads long-tail CPCs for niche B2B terms.

---

## Which channels can be safely automated or semi-automated, and which must stay manual

### Takeaway
Automate research, drafting, listing generation, tracking and internal or owned-channel actions. Keep any public post or comment, community interaction, launch, outbound message batch, and platform submission human-approved and human-posted. Community platforms (HN, Reddit, LinkedIn) actively detect and punish automation and AI-generated participation.

### Cited Findings
- Show HN forbids soliciting upvotes and excludes landing and signup pages, and HN reportedly bans AI-generated or AI-edited comments (secondhand) — [HN](https://news.ycombinator.com/showhn.html); [daily.dev](https://business.daily.dev/resources/hacker-news-marketing-developer-tools-show-hn-launch-day-sustained-coverage/)
- Reddit flags duplicate copy-pasted comments and simultaneous cross-subreddit promotion as coordinated spam. A vendor claims about 70% of automated posting accounts were wiped out in 2025 (unverified) — [Redship](https://redship.io/blog/reddit-self-promotion-rules-2026)
- LinkedIn has removed major automation vendors, and automated accounts face locks or bans — [DesignRush](https://news.designrush.com/linkedin-automation-changes-b2b-outreach); [DEV dspv](https://dev.to/dspv/linkedin-automation-is-it-legal-terms-of-service-explained-2026-46e1)
- Email spam-complaint thresholds (0.1% target, 0.3% hard limit) penalize careless automated volume — [Google](https://support.google.com/mail/answer/14229414)
- Directory UTM tracking is recommended to attribute signups — [OrangeBot](https://orangebot.ai/blog/betalist-alternatives-2026)

### Inferences
- Safe to fully automate:
  - Pain-point mining
  - Thread monitoring
  - Drafting (replies, emails, listings)
  - Listing-asset generation
  - Free-tool generation
  - UTM and analytics attribution
  - Waitlist email nurture to opted-in users
  - Portfolio cross-links
  - Review-request emails to real users
  - Ad-test setup within a capped budget
- Human-in-the-loop, required:
  - Any public post or comment
  - Show HN and Product Hunt submissions and replies
  - Directory submissions involving terms or captchas
  - Each cold-email batch
  - Ad spend approval
  - Marketplace submissions (platform review)
- Never automate: voting, multiple accounts, LinkedIn automation, or AI-written comments on HN.

### Gaps
- Product Hunt's current rules on AI-generated comments or automated activity were not retrieved.

---

## Implications for the factory app

### Takeaway
Re-orient the factory from "landing page per idea" toward three things. First, marketplace-native products where an ecosystem has buyer intent. Second, a free, usable tool per idea, which serves as both lead magnet and HN-eligible launch. Third, a human-approved "distribution queue" that prepares every outward action but never posts by itself.

### Cited Findings
- The evidence behind each feature is cited in the sections above: marketplace compounding ([Barn2](https://barn2.com/blog/shopify-app-store-saturation/)), Show HN eligibility rules ([HN](https://news.ycombinator.com/showhn.html)), Reddit enforcement patterns ([Redship](https://redship.io/blog/reddit-self-promotion-rules-2026)), email thresholds ([Google](https://support.google.com/mail/answer/14229414)), and newsletter and ad CPCs ([DEV](https://dev.to/rafsilva85/how-newsletter-sponsorship-drove-sales-for-my-developer-tool-side-project-3fj4); [PostHog](https://posthog.com/handbook/content/newsletter-ads))

### Inferences
**Features to automate (no human needed)**
1. **Channel-fit scoring per idea:** tag each pain point with its likely home ecosystem (Shopify, Jira, Notion, Chrome, WordPress, monday.com, MCP) and score "marketplace-first" vs "standalone web". Prefer ideas phrased as "I wish [platform] could…". For each marketplace, pull the category's competitor count, review counts and pricing; Barn2-style signals (age and reviews dominate) estimate how winnable the niche is.
2. **Free-tool generator:** for each idea, produce a single-purpose, signup-free free tool on the subdomain, with the waitlist as an optional upsell. This makes the page Show HN-eligible and SEO-able. Enforce uniqueness and quality checks so the tools are not near-duplicates.
3. **Listing kit generator:** a canonical product profile (names, tagline, short and long descriptions, categories, screenshots, logo, pricing, FAQ) auto-adapted to the field limits of each marketplace, directory (AlternativeTo, SaaSHub, Uneed, Fazier, Peerlist, BetaList, AI-tool directories), MCP directory and Product Hunt.
4. **Thread radar:** reuse the Reddit/HN/StackExchange miner to find live "how do I…/is there a tool for…" threads matching a built product. Rank them by intent and recency, record each subreddit's self-promotion rules, and draft a helpful answer that solves the problem first.
5. **Attribution:** auto-UTM every outbound link; dashboard of visits, waitlist signups and conversion by channel and idea, so channel ROI is measured, not guessed.
6. **Owned-channel nurture:** double-opt-in waitlist emails, launch notifications, and portfolio cross-promotion ("other tools by this maker") across all subdomains and products. Do this with compliant one-click unsubscribe and domain authentication.
7. **Review and testimonial requests:** automated, timed requests to real active users (critical on marketplaces, where review count predicts revenue).
8. **Cold-email preparation:** ICP definition and prospect discovery from public pain signals, personalized drafts referencing the prospect's own words, compliance checks (address, unsubscribe, CASL/GDPR flag by country), and a send scheduler capped per inbox per day on a secondary domain.
9. **Ad-test harness:** generate keyword lists from mined pain phrasing and ad copy, run capped tests (for example ≤$5/day, fixed duration) after approval, and report cost per waitlist signup per idea.
10. **Launch-prep kits:** Show HN title in the "[what] – [differentiator]" format, a maker's first comment, PH gallery assets, and a launch checklist. Drafts only.
11. **Build-in-public drafts:** weekly metrics posts generated from real factory data for the founder to edit.

**Must keep a human in the loop (human approves and posts)**
1. Every public post, comment or reply on Reddit, HN, Indie Hackers, forums, Discord or Slack, posted from the founder's own real account. Only drafts come from the app, and no copy-paste duplicates.
2. Show HN and Product Hunt submissions and all launch-day replies. No vote solicitation; check HN karma and eligibility first.
3. Directory and marketplace submissions, which involve terms acceptance, captchas, paid tiers and platform review.
4. Each cold-email batch: review the list and copy before sending. Kill switch if complaint or bounce thresholds rise.
5. Any ad spend and budget changes.
6. Newsletter sponsorship purchases.
7. Partnership and affiliate agreements.

**Must never be automated (hard guardrails in the app)**
- Upvoting or vote rings; multiple or sock-puppet accounts.
- Auto-posting to communities.
- AI-generated comments posted as if human on HN.
- LinkedIn automation or scraping.
- Bulk cold sending from the primary domain.
- Emailing Canadian recipients without a documented consent basis.

### Gaps
- No primary-source evidence was found on how search engines and AI answer engines treat many programmatically generated subdomain landing and tool pages. This should be researched separately before scaling the per-idea subdomain approach.
