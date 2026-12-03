# AI Search Optimization (GEO / AEO / AIO / LLMO) for Small SaaS Products — state of evidence, December 2026

Scope note: Researched 2026-12-02. This field changes month to month (Google published its first official AI-search guide and AI-manipulation spam language only in May 2026; citation-share studies swing widely between quarters). Many figures below come from SEO/GEO vendor blogs that re-publish each other's numbers. Where only a secondary source was available, this is flagged "(secondary)". Year of each study is given where known.

## 1. How the AI assistants retrieve and choose sources (and robots.txt implications)

### Takeaway
All the big assistants answer "live" questions by running a conventional search (Google's index for AI Overviews/AI Mode/Gemini, Bing for Copilot, their own crawler-built indexes plus partners for ChatGPT, Perplexity and Claude) and then citing a subset of the retrieved pages. So the first requirement is boring: be crawlable and indexed by Google and Bing, and do not block the *search* bots (OAI-SearchBot, Claude-SearchBot, PerplexityBot). Blocking *training* bots (GPTBot, ClaudeBot, Google-Extended) is a separate, independent choice.

### Cited Findings
- Google: AI Overviews and AI Mode use "query fan-out" — they issue multiple related searches across subtopics and data sources, then show a wider, more diverse set of supporting links than classic results. AI Mode targets complex/comparison queries; AI Overviews only trigger when Google judges them additive. The two features may use different models, so their links differ. — [Google Search Central: AI features and your website](https://developers.google.com/search/docs/appearance/ai-features)
- Google: to appear, a page must simply be indexed and eligible to show in Search with a snippet; "no additional requirements" and "no special optimizations" are needed; meeting requirements does not guarantee being shown. — [Google Search Central](https://developers.google.com/search/docs/appearance/ai-features)
- Google controls: Googlebot robots.txt rules control crawling for Search (and therefore AI Overviews/AI Mode); `nosnippet`, `data-nosnippet`, `max-snippet`, `noindex` limit what is shown; the separate `Google-Extended` token controls use for AI training and grounding in *other* Google systems (e.g. Gemini) — it does not remove you from AI Overviews. — [Google Search Central](https://developers.google.com/search/docs/appearance/ai-features); Google-Extended has no separate HTTP user-agent string — [geotoolbox.ai (secondary)](https://geotoolbox.ai/blog/ai-crawlers)
- Google published a dedicated guide, "Optimizing your website for generative AI features on Google Search," on ~May 15, 2026 (reported update July 10, 2026); its core message is that AI features are built on Google's core ranking and quality systems, so normal SEO applies, and "AEO" is not treated as a separate discipline. — [Semrush coverage (secondary)](https://www.semrush.com/blog/google-publishes-generative-ai-search-guide/); [ppc.land (secondary)](https://ppc.land/googles-new-guide-for-ai-search-what-seo-really-needs-now/)
- OpenAI has three relevant bots, each controlled independently: **OAI-SearchBot** ("for search"; controls whether you appear in ChatGPT search answers; opted-out sites may still appear as plain navigational links; changes take ~24h), **GPTBot** (training only; blocking it does not remove you from search), **ChatGPT-User** (user-initiated fetches; "robots.txt rules may not apply"; "not used to determine whether content may appear in Search"). There is also OAI-AdsBot for ChatGPT ad landing pages. — [OpenAI crawler docs](https://developers.openai.com/api/docs/bots)
- Anthropic operates **ClaudeBot** (training), **Claude-User** (fetches pages when a Claude user asks; blocking reduces visibility in user-directed search) and **Claude-SearchBot** (indexes for search; blocking means content "isn't indexed for search"). All three honor robots.txt; blocking Anthropic IPs is not a reliable opt-out because it prevents reading robots.txt. — [Anthropic/Claude Help Center](https://support.claude.com/en/articles/8896518-does-anthropic-crawl-data-from-the-web-and-how-can-site-owners-block-the-crawler)
- Perplexity: PerplexityBot is described as a search-index crawler that follows robots.txt; Perplexity-User (user-initiated) generally ignores robots.txt. — [geotoolbox.ai (secondary)](https://geotoolbox.ai/blog/ai-crawlers)
- Common practitioner recipe (2026): allow OAI-SearchBot, Claude-SearchBot, PerplexityBot; block or allow GPTBot/ClaudeBot/Google-Extended depending on training preference. — [geotoolbox.ai (secondary)](https://geotoolbox.ai/blog/ai-crawlers)
- Microsoft Copilot and Bing AI summaries cite pages from Bing's index; Bing Webmaster Tools' AI Performance report shows which of your URLs Copilot/Bing AI cite and the "grounding queries" (launched as public preview ~Feb 2026; later additions reported). — [Search Engine Journal](https://www.searchenginejournal.com/bing-webmaster-tools-adds-ai-citation-performance-data/566874/); [CXL](https://cxl.com/blog/bing-ai-visibility-tracking-webmaster-tools/)
- Recommendations are highly stochastic: in the SparkToro/Gumshoe study (early 2026), each prompt was run 60–100 times per platform; ChatGPT and Google AI Overviews returned the same brand list <1% of the time; list, order and length differ nearly every run, though the underlying intent is stable. — [Search Engine Journal](https://www.searchenginejournal.com/ai-recommendations-change-nearly-every-query-sparktoro/566242); [Search Engine Land](https://searchengineland.com/ai-recommendation-lists-rarely-repeat-study-468076). Conductor disputes the "essentially random" framing: consistency depends on prompt type, and the same brand leads 91% of the time on comparison-style prompts. — [Conductor](https://www.conductor.com/academy/ai-recommendation-consistency-analysis/)

### Inferences
- There are two routes into an AI answer: (a) live retrieval (search index → citation), which a new product can influence within weeks; (b) parametric memory from training data, which only changes when models are retrained and is dominated by brands already widely discussed on the web. A brand-new product should treat (a) as its only realistic lever for the first year.
- Because ChatGPT search, Copilot and many others lean on Bing, a solo founder should submit sites to Bing Webmaster Tools (and use IndexNow) as well as Google Search Console — Bing is often neglected.
- Blocking training bots is low-risk for retrieval visibility per the vendors' own docs, but may reduce long-run presence in model memory; for a product that *wants* to be known, allowing all of them is the simpler default.

### Gaps
- I did not fetch Perplexity's own crawler documentation; Perplexity details are from secondary sources. (Note from background knowledge, not verified this session: Cloudflare publicly accused Perplexity in Aug 2025 of using undeclared crawlers to evade robots.txt blocks.)
- Exact index sources for ChatGPT search (Bing vs. OpenAI's own index vs. other partners) and for Claude's web search are not officially documented in detail.
- Gemini app grounding specifics (beyond Google-Extended) not documented in sources found.

## 2. What research shows improves citation / recommendation

### Takeaway
The only academic evidence (GEO paper, KDD 2024) shows that adding citations, quotations and statistics to a page raised its visibility in *simulated* generative answers by ~30–40%, mostly helping lower-ranked pages, while keyword stuffing hurt. Industry correlation studies say the biggest observable predictor of AI brand visibility is how often a brand is *mentioned across the web* (especially in third-party "best X" lists, Reddit, Wikipedia, review sites), not on-page tricks. Almost all industry evidence is correlational and vendor-produced.

### Cited Findings
- GEO paper (Aggarwal et al., Princeton/Georgia Tech/AI2/IIT Delhi; arXiv Nov 2023, KDD 2024) tested 9 methods. Top methods — Cite Sources, Quotation Addition, Statistics Addition — gave ~30–40% relative gains on Position-Adjusted Word Count and 15–30% on Subjective Impression; Fluency and Easy-to-Understand gave 15–30%; "Authoritative" tone gave no significant gain; Keyword Stuffing performed worse than baseline. — [arXiv 2311.09735v3](https://arxiv.org/html/2311.09735v3)
- GEO paper: gains concentrate on lower-ranked sources — for a source ranked 5th, Cite Sources +115%, Quotation +99.7%, Statistics +97.9%; for the rank-1 source the same methods *reduced* visibility (−30%, −23%, −21%). Best combination: Fluency + Statistics. On real Perplexity.ai (200-query subset, sources supplied as uploads) Quotation ~+22% and Statistics ~+37%; keyword stuffing ~10% worse. Effects vary by domain (e.g., statistics best for law/government/opinion; quotations best for people & society/history). — [arXiv 2311.09735v3](https://arxiv.org/html/2311.09735v3)
- GEO paper limitations (authors' own): only two engines tested, engines evolve, LLM-judged metrics, query mix shifts. — [arXiv 2311.09735v3](https://arxiv.org/html/2311.09735v3)
- Critiques (2026): a 2026 paper (Tian et al.) reports generic GEO rules (add statistics, authoritative tone, fluency) fail to improve and can degrade citation for certain topic categories; a 2026 critical survey frames visibility as a distribution depending on engine, date, location, query wording and generation randomness. No independent replication of the 40% figure was found. — [arXiv 2603.09296](https://arxiv.org/pdf/2603.09296); [Critical Survey of GEO, July 2026](https://www.alphaxiv.org/abs/2607.14035.md)
- Ahrefs (May 2025, ~75,000 brands): branded web mentions had the strongest correlation with AI Overview visibility (Spearman 0.664), then branded anchors (0.527) and branded search volume (0.392); referring domains (0.295), backlinks (0.218) and ad spend (~0.215) were weaker. Top-quartile-by-mentions brands averaged 169 AI Overview mentions vs 14 for the next quartile ("winner-takes-all"); 26% of brands had zero AI Overview mentions. Correlation, not causation. — [Ahrefs](https://ahrefs.com/blog/ai-overview-brand-correlation/)
- Most-cited domains in ChatGPT shift heavily by study and month: Ahrefs' Nov 2026 list puts Wikipedia (10.1%), Reddit (6.2%), Consumer Reports (4.4%) on top; a Similarweb Jan–Feb 2026 analysis had Wikipedia 13.15%, Reddit 11.97%; earlier 2026 Ahrefs Brand Radar data had Reddit ~16.8% and Wikipedia ~7.0%. Several roundups report a late-2025 shift from Reddit/Wikipedia toward editorial sources. — [Ahrefs: 50 most-cited websites in ChatGPT](https://ahrefs.com/blog/most-cited-domains-in-chatgpt/); [saasylinks roundup of 7 studies (secondary)](https://saasylinks.com/blog/most-cited-websites-chatgpt/)
- "Best X" lists: Ahrefs (Glen Allsopp, Dec 2025; 750 ChatGPT prompts in software/products/agencies, 26,283 source URLs) found "best X" blog listicles were 43.8% of page types ChatGPT cited. — [Ahrefs best-lists research](https://ahrefs.com/blog/best-lists-research/)
- Self-promotional listicles (brand ranks itself #1): Peec AI (Mar 2026, 232k citations) ~11% of citations, lowest in ChatGPT (~4%) vs ~10–11% in AI Mode and Perplexity; Peec advises against them for reputational/algorithmic risk. — [Peec AI](https://peec.ai/blog/self-promotional-listicles-analysis-from-232k-citations). Ahrefs' experiment (July 2026) found self-promotion "works—until it backfires" and works best when the brand naturally fits the query (66.4% of responses for "best SEO conferences 2026" vs 15.8% for "best marketing conferences 2026"). — [Ahrefs experiment](https://ahrefs.com/blog/self-promotional-content-ai-seo-experiment/). Scrunch (Sep 2026) found a modest lift when self-ranked lists are cited. — [ppc.land](https://ppc.land/self-ranked-brands-gain-ai-recommendations-from-4-to-7-scrunch-finds/)
- Seer Interactive: listicles were 16.6% of 2M ChatGPT citations but declining (~30% month-over-month decline headline; "the listicle window is closing"); pages with the current year ("2026") started growing — a freshness signal. — [Seer Interactive](https://www.seerinteractive.com/insights/the-listicle-window-is-closing-in-ai-search-30-decline-mom)
- Google's own advice for AI features: focus on non-commodity (original, unique) content, clear headings, good images/video. — [ppc.land (secondary, on Google's May 2026 guide)](https://ppc.land/googles-new-guide-for-ai-search-what-seo-really-needs-now/)

### Inferences
- Defensible on-page practice for generated landing pages: include specific, sourced numbers, real quotes (from users/experts), and outbound citations; write clearly. This is cheap, also helps humans, and has the only peer-reviewed support — but expect much smaller effects in production than the 40% lab figure.
- The bigger lever is off-page: getting mentioned in third-party "best [category] tools" listicles, Reddit threads, review sites (G2/Capterra/Product Hunt), YouTube, and niche communities. That is a distribution/PR task, not a page-generation task.
- Narrow, specific positioning helps: a micro-SaaS that is the obvious answer to a very specific query ("best X for Y niche") has a better shot than competing on broad categories (consistent with the Ahrefs natural-fit experiment).

### Gaps
- No found study isolates causal effect of Reddit/G2/Capterra presence on citation for a *new* SaaS; evidence is correlational.
- YouTube's share of AI citations was not verified in this session's sources.
- Could not verify the Tian et al. 2026 paper's detailed numbers (only search-snippet level).

## 3. Brand mentions vs backlinks; how a brand-new product gets into LLM answers

### Takeaway
Mentions beat links in correlation studies, and the answer engines heavily favor third-party list/review/community pages. A brand-new micro-SaaS realistically gets into AI answers by (1) ranking its own pages for very long-tail, specific queries where little competition exists, and (2) earning mentions on pages the engines already retrieve (listicles, Reddit/community threads, directories, reviews). Getting into broad "best CRM" answers is unrealistic.

### Cited Findings
- Branded web mentions (0.664) correlate more strongly with AI Overview visibility than referring domains (0.295) or backlinks (0.218). — [Ahrefs](https://ahrefs.com/blog/ai-overview-brand-correlation/)
- Strong concentration: top mention-quartile brands get ~12x the AI Overview mentions of the next quartile. — [Ahrefs](https://ahrefs.com/blog/ai-overview-brand-correlation/)
- Third-party listicles are the dominant cited page type for software recommendation prompts (43.8%). — [Ahrefs](https://ahrefs.com/blog/best-lists-research/). Wix AI Search Lab: 80.9% of listicle citations were third-party vs 19.1% self-promotional. — [Wix AI Search Lab](https://www.wix.com/studio/ai-search-lab/research/content-types-most-cited-by-llms)
- AI Overviews: Seer reports cited brands got ~20,743 organic clicks per million impressions vs ~9,445 for uncited brands (correlation; Seer says it cannot claim causation). — [presenc.ai summary of Ahrefs/Pew/Seer (secondary)](https://presenc.ai/research/ai-overviews-ctr-impact-2026)
- Google's guidance stresses non-commodity content as the way to stand out. — [ppc.land (secondary)](https://ppc.land/googles-new-guide-for-ai-search-what-seo-really-needs-now/)

### Inferences
- Practical path for a new product: launch posts (Product Hunt, Hacker News "Show HN", relevant subreddits *as the founder, disclosed*), listing on free directories/review sites, pitching inclusion to existing "best X tools" articles (many authors update them), answering real questions in communities, and publishing honest comparison pages ("[Product] vs [Incumbent]").
- For a factory producing many products, the off-page work does not scale cheaply and should be reserved for ideas that show demand signals.
- Expect months before mentions accumulate; parametric (model memory) inclusion likely takes a model generation (a year or more).

### Gaps
- No rigorous time-to-first-citation data for brand-new products found.
- No data found on whether Product Hunt / Hacker News listings specifically get cited by assistants.

## 4. llms.txt and similar proposals

### Takeaway
llms.txt (a markdown site summary at /llms.txt, proposed 2024) has no demonstrated effect. Google explicitly says it does not use it for AI Overviews/AI Mode; no major AI company has committed to reading it in production; log studies show AI crawlers rarely request it. It is harmless and cheap, so auto-generating it is fine, but it must not be sold to users as a visibility feature.

### Cited Findings
- Google says you don't need new machine-readable files, AI text files, markup or special schema for AI features. — [Google Search Central](https://developers.google.com/search/docs/appearance/ai-features)
- Google's Gary Illyes said (July 2025) Google doesn't support llms.txt and isn't planning to. — [Limy (secondary)](https://limy.ai/blog/llms-txt-in-2026-the-full-guide)
- Reported log/correlation evidence (all secondary; verify before quoting): Ahrefs analysis of ~137k sites found 97% of llms.txt files got zero requests; Otterly saw 84 llms.txt requests among >62,100 AI-bot visits over 3 months; SE Ranking (~300k domains) found no correlation with AI citations; a Search Engine Land 10-site test found 8 with no change. — [1clickreport](https://www.1clickreport.com/blog/llms-txt-evidence-2026); [Optimizely](https://www.optimizely.com/field-notes/articles/does-llms-txt-work); [aiscan.site](https://aiscan.site/blog/does-llms-txt-actually-work-2026)
- No major AI vendor publicly commits to reading llms.txt in production (as of these 2026 sources). — [Optimizely (secondary)](https://www.optimizely.com/field-notes/articles/does-llms-txt-work)

### Inferences
- Generate llms.txt as a zero-cost courtesy (it may be used by coding agents/docs tools reading developer docs), but don't spend engineering or marketing claims on it.

### Gaps
- Primary data for the Ahrefs 97% and SE Ranking 300k-domain figures not fetched.

## 5. Structured data, FAQ pages, comparison tables, freshness, format

### Takeaway
Structured data correlates with being cited (better-maintained sites use it), but the best causal test found no independent effect, and Google says special schema isn't needed. Keep schema accurate (Organization, SoftwareApplication, Product/Offer) because it's cheap and helps classic search, but don't expect AI lift. Freshness (visible current dates/years) and clear, extractable formats (headings, tables, lists) show weak-to-moderate signals in industry data.

### Cited Findings
- Google: structured data should be consistent with visible text; no special schema.org needed for AI features. — [Google Search Central](https://developers.google.com/search/docs/appearance/ai-features)
- Correlation (secondary): SE Ranking 2026 — ~65% of AI Mode citations and ~71% of ChatGPT citations carry structured data; SISTRIX (96,418 pages) — FAQPage-schema pages cited ~1.5x as often (correlation). Causal (secondary): an Ahrefs test of 1,885 pages found near-zero independent effect of adding schema on AI citation rates (dates reported inconsistently, ~2025–2026). — [authoritytech.io](https://authoritytech.io/blog/schema-markup-structured-data-ai-search-citations-impact-2026); [authoritytech.io on Ahrefs test](https://authoritytech.io/curated/schema-markup-ai-citations-ahrefs-study-2026)
- FAQ rich results reportedly removed from Google Search in 2026 (reported date May 7, 2026; secondary — verify). — [authoritytech.io (secondary)](https://authoritytech.io/blog/schema-markup-structured-data-ai-search-citations-impact-2026)
- Freshness: Seer saw pages containing "2026" start growing among ChatGPT listicle citations. — [Seer Interactive](https://www.seerinteractive.com/insights/the-listicle-window-is-closing-in-ai-search-30-decline-mom)
- Google recommends clear headings and textual content plus internal links. — [Google Search Central](https://developers.google.com/search/docs/appearance/ai-features); [ppc.land](https://ppc.land/googles-new-guide-for-ai-search-what-seo-really-needs-now/)

### Inferences
- Landing page template should: put a plain one-sentence "what it is / who it's for" definition near the top; use descriptive H2s phrased like real questions; include an honest comparison table vs named alternatives; show pricing in text; show "last updated" dates and keep them truthful; render content server-side (AI fetchers often don't run JS — inferred, not verified here).
- Do not fake freshness (bumping dates without changes) — it's low-value and could look manipulative.

### Gaps
- No rigorous study found on comparison tables or Q&A formatting causally affecting citations.
- JavaScript rendering capabilities of OAI-SearchBot/Claude-SearchBot/PerplexityBot not verified this session.

## 6. Traffic impact: AI Overview CTR, AI referral share, conversion quality

### Takeaway
AI Overviews reduce organic clicks substantially (estimates cluster around −35% to −58% for top results); being cited partly offsets this. AI assistants send a small but fast-growing slice of referral traffic, dominated by ChatGPT; per-visit conversion is often reported higher than Google organic, but that evidence is thin and contested.

### Cited Findings
- Ahrefs: AI Overviews cut CTR for position 1 by 34.5% (Apr 2025 study) and by 58% in Dec 2025 data; −50.8% position 2, −46.4% position 3. — [presenc.ai summary (secondary)](https://presenc.ai/research/ai-overviews-ctr-impact-2026); original: [Ahrefs update](https://ahrefs.com/blog/ai-overviews-reduce-clicks-update/) (not fetched)
- Seer Interactive: organic CTR on AIO queries 1.31% (Dec 2025) rising to 2.36% (Feb 2026) vs 3.82% without AIO. — [presenc.ai (secondary)](https://presenc.ai/research/ai-overviews-ctr-impact-2026)
- Pew: clicks to results roughly halved when an AI summary appeared (15% → 8% of visits). SparkToro/Similarweb: 68.01% of US Google searches sent no click in Jan–Apr 2026. A synthesis of eight studies estimates ~40% organic CTR loss when an AIO appears. — [presenc.ai (secondary)](https://presenc.ai/research/ai-overviews-ctr-impact-2026); [driven-metrics (secondary)](https://driven-metrics.com/blog/ai-overview-click-through-rate/)
- Google claims clicks from AI Overviews tend to be higher quality (users spend more time on site). — [Google Search Central](https://developers.google.com/search/docs/appearance/ai-features)
- Referral share among AI platforms (2026, varies by method): SE Ranking (63,987 sites) ChatGPT 78%, Perplexity 15%, Gemini 6.4%; Conductor ChatGPT ~87.4%, Perplexity ~2.8%; First Page Sage (218 client sites) ChatGPT 67.9%. SE Ranking reports AI traffic grew ~16x from 2024 to 2026. — [SE Ranking](https://seranking.com/blog/ai-traffic-research-study/); [First Page Sage](https://firstpagesage.com/seo-blog/ai-impact-on-website-traffic-report/)
- Conversion: Seer single-client case study — ChatGPT referrals converted 15.9%, Perplexity 10.5%, Google organic 1.76% (one site, undefined GA4 key events); First Page Sage — ChatGPT visitors 4.7% lead conversion vs 1.9% Google organic; a 12-month 973-site study found ChatGPT referrals ~13% *worse* than Google organic for transactional purchases. — [letslaunch.today summary (secondary)](https://letslaunch.today/blog/should-you-want-ai-referral-traffic); [First Page Sage](https://firstpagesage.com/seo-blog/ai-impact-on-website-traffic-report/)

### Inferences
- For a small SaaS, AI referral traffic will likely be a small absolute number (low single-digit % of visits) but worth tracking because visitors arrive pre-qualified by a recommendation. Don't build a business case on it.
- Some AI-influenced visits arrive as "direct" (users copy names, no referrer) — attribution undercounts; a "How did you hear about us?" field with an "AI assistant" option is a cheap fix.

### Gaps
- The overall share of total web traffic coming from AI assistants (vs Google) in late 2026 was not pinned down from a primary source; figures above are AI-platform shares, not shares of all traffic.
- Conversion figures are vendor/case-study quality; no robust independent study found.

## 7. Measurement tools and DIY prompt tracking

### Takeaway
Paid trackers (Otterly ~$29/mo up to Ahrefs Brand Radar ~$199–$699/mo) all do the same core thing: run a fixed set of prompts on several engines repeatedly and record whether your brand is mentioned/cited. Because answers are highly stochastic, single-run "rankings" are noise — measure mention *rate* over many runs. Free first-party data exists: Bing Webmaster Tools AI Performance (Copilot citations) and Google Search Console (AI features traffic folded into "Web"). A solo founder can DIY via APIs for a few dollars a month.

### Cited Findings
- Pricing (2026, secondary, verify on vendor pages): Otterly.AI ~$29/mo (15–20 prompts), ~$189/mo (100 prompts); Peec AI ~€85–$95/mo starter (50 prompts), up to ~$495; Profound $99 ChatGPT-only starter / $399 multi-engine per one source, enterprise-only custom pricing per a Nov 2026 source; Semrush AI Visibility Toolkit ~$99/mo per domain (25 prompts); Ahrefs Brand Radar custom prompts from ~$50/mo, AI Visibility Index ~$199/mo, full coverage ~$699/mo. — [hashmeta.ai](https://hashmeta.ai/compare/best-ai-visibility-tools); [justinmckelvey.com](https://justinmckelvey.com/blog/best-ai-visibility-tools); [canlah.ai](https://canlah.ai/blog/ai-visibility-tool-pricing-2026/); [surmado](https://www.surmado.com/blog/best-ai-visibility-tools-2026)
- Bing Webmaster Tools AI Performance: free; shows total citations, cited pages and grounding queries for Copilot/Bing AI; measures citations not clicks; excludes ChatGPT, Perplexity, Google, Claude, Gemini. — [Search Engine Journal](https://www.searchenginejournal.com/bing-webmaster-tools-adds-ai-citation-performance-data/566874/); [CXL](https://cxl.com/blog/bing-ai-visibility-tracking-webmaster-tools/)
- Google: AI Overviews/AI Mode appearances are included in Search Console Performance under "Web" (per Google's AI features page); secondary coverage of Google's May 2026 guide mentions a "Generative AI performance report" in Search Console — conflict/unclear; verify in Search Console. — [Google Search Central](https://developers.google.com/search/docs/appearance/ai-features); [Semrush coverage (secondary)](https://www.semrush.com/blog/google-publishes-generative-ai-search-guide/)
- SparkToro study authors concluded rank-position tracking is mostly noise ("any product selling AI rank movement is selling fiction"); measure visibility as frequency across many runs. — [Search Engine Land](https://searchengineland.com/ai-recommendation-lists-rarely-repeat-study-468076)

### Inferences
- DIY design (cheap): for each product, auto-generate 10–30 buyer-intent prompts ("best tool to X for Y", "alternatives to [incumbent]", "how do I X"); run each N≥5 times weekly through search-enabled APIs (e.g., OpenAI Responses API with web search tool, Perplexity Sonar API, Gemini with Google Search grounding, Claude with web search tool); parse answers for brand mention, domain citation, competitor mentions, and cited URLs; store and chart mention-rate with confidence intervals. Note API answers can differ from consumer app answers (different models/settings) — treat as a proxy.
- Also log server-side AI bot hits (OAI-SearchBot, ChatGPT-User, Claude-SearchBot, Claude-User, PerplexityBot, Perplexity-User) and referrers (chatgpt.com, perplexity.ai, copilot.microsoft.com, gemini.google.com, claude.ai) — these are free, first-party signals that a page is being retrieved.
- The list of *cited URLs* from tracking is itself actionable: it tells the founder which third-party listicles/threads to pursue for inclusion.

### Gaps
- Exact current per-call API costs for search-grounded queries on each provider not verified in this session.
- Whether API search results match consumer ChatGPT/Perplexity results was not quantified in sources found.

## 8. Ethical / risky tactics and consequences

### Takeaway
Google formally treats manipulating generative AI responses as spam (May 2026), naming biased self-ranking listicles and hidden "prompt-injection" text; consequences range from removal from AI features to manual actions. Fake reviews carry FTC civil penalties of ~$51k–$53k per violation in the US. Self-promotional listicles can work short-term but have documented backfire risk. A factory that automates any of these at scale multiplies risk across every product and the shared domain/brand.

### Cited Findings
- Google's spam policies (updated ~May 15, 2026) describe attempting to manipulate generative AI responses in Google Search as spam; coverage names biased ranking listicles and "summarize with AI"/hidden-instruction prompt-injection patterns; possible outcomes include manual actions, algorithmic demotion, or removal from AI Overviews/AI Mode (secondary coverage; Google's policy text refers to "generative AI responses in Google Search"). — [WinBuzzer](https://winbuzzer.com/2026/05/17/google-search-spam-policy-ai-overviews-ai-mode-manipulation-xcxwbn/); [paralax.ai](https://paralax.ai/blog/google-ai-search-spam-policy-generative-responses-2026)
- Indirect prompt injection = adversarial instructions embedded in web content targeting browsing LLMs. — [Wikipedia: Prompt injection](https://en.wikipedia.org/wiki/Prompt_injection)
- Self-promotional content "works—until it backfires" (Ahrefs experiment, 2026); Peec AI advises against self-promo listicles. — [Ahrefs](https://ahrefs.com/blog/self-promotional-content-ai-seo-experiment/); [Peec AI](https://peec.ai/blog/self-promotional-listicles-analysis-from-232k-citations)
- FTC Consumer Reviews and Testimonials Rule (16 CFR Part 465), in force Oct 21, 2024: bans fake and AI-generated reviews, paid/insider reviews, review suppression; civil penalties reported as $51,744 (2025) or $53,088 (2026 adjustment) per violation; FTC + Illinois AG sued Premium Home Service (May 2026) over fake listings/reviews (secondary; verify). — [Benesch law firm](https://www.beneschlaw.com/insight/five-stars-zero-tolerance-ftc-turns-up-enforcement-under-consumer-review-rule/); [felukaa (secondary)](https://felukaa.com/community/blog/ftc-fake-reviews-enforcement-2026)
- GEO raises concerns about concentrated and undisclosed commercial influence (2026 position paper). — [arXiv 2606.12439](https://arxiv.org/html/2606.12439)

### Inferences
- Reddit astroturfing (sock-puppet accounts, undisclosed promotion) violates Reddit's rules and typically gets accounts/domains banned and publicly called out; for a factory, a domain-level ban would hit all products. (Reddit policy specifics not fetched this session.)
- Hidden text aimed at LLMs is also a security/abuse signal for AI vendors, not just Google; treat as never-do.

### Gaps
- Did not retrieve Reddit's official self-promotion/spam policy or documented AI-vendor penalties (OpenAI/Perplexity/Anthropic) for manipulative pages.
- FTC penalty figure not confirmed against an FTC primary page.

## 9. Implications for the factory app

### Takeaway
Build the factory to (a) generate technically clean, honest, citation-friendly pages by default, (b) automate measurement (prompt tracking + bot/referrer logs + Bing/Google console data), and (c) surface off-page opportunities to the founder — while hard-blocking manipulative tactics. Set expectations: a new micro-SaaS can plausibly win citations on narrow long-tail prompts within weeks to months; broad category recommendations are unrealistic without real third-party mentions.

### Cited Findings
- Indexing + snippet eligibility is the only formal requirement for Google AI features. — [Google Search Central](https://developers.google.com/search/docs/appearance/ai-features)
- Search bots (OAI-SearchBot, Claude-SearchBot) must be allowed for ChatGPT/Claude search visibility; training bots are independent. — [OpenAI](https://developers.openai.com/api/docs/bots); [Anthropic](https://support.claude.com/en/articles/8896518-does-anthropic-crawl-data-from-the-web-and-how-can-site-owners-block-the-crawler)
- Stats/quotes/citations help in lab conditions; keyword stuffing hurts. — [arXiv 2311.09735v3](https://arxiv.org/html/2311.09735v3)
- Mentions and third-party listicles dominate. — [Ahrefs](https://ahrefs.com/blog/ai-overview-brand-correlation/); [Ahrefs](https://ahrefs.com/blog/best-lists-research/)
- Answers are stochastic; track rates, not ranks. — [Search Engine Land](https://searchengineland.com/ai-recommendation-lists-rarely-repeat-study-468076)
- Manipulation of AI responses = Google spam (2026). — [WinBuzzer](https://winbuzzer.com/2026/05/17/google-search-spam-policy-ai-overviews-ai-mode-manipulation-xcxwbn/)

### Inferences — concrete features
1. **Crawlability preset per site**: robots.txt template allowing Googlebot, Bingbot, OAI-SearchBot, ChatGPT-User, Claude-SearchBot, Claude-User, PerplexityBot (training bots configurable, default allow); XML sitemap; server-rendered HTML; canonical tags; automatic IndexNow ping + Bing Webmaster and Google Search Console verification checklist.
2. **"Citable page" template**: one-sentence definition up top; who it's for; question-style H2s; real pricing in text; honest comparison table vs named alternatives; a few specific, *sourced* statistics with outbound citations; genuine quotes only (from real users/experts, with consent); visible truthful "last updated" date; accurate Organization/SoftwareApplication/Offer schema matching visible text.
3. **llms.txt auto-generated** but labelled "no proven effect" in the UI.
4. **AI-visibility tracker (DIY)**: per product, auto-generate 10–30 buyer-intent prompts; weekly scheduled runs (N≥5 per prompt) across OpenAI/Perplexity/Gemini/Claude search-enabled APIs; record mention rate, citation of own domain, competitors named, and cited third-party URLs; trend charts with uncertainty bands; cost cap per product.
5. **First-party signals dashboard**: parse server/CDN logs for AI bot user agents and AI referrers (chatgpt.com, perplexity.ai, copilot, gemini, claude.ai); import Bing AI Performance and Search Console data; signup form "How did you hear?" with "ChatGPT/AI assistant" option.
6. **Opportunity finder**: from tracked answers, list the third-party listicles, Reddit threads, directories and review sites that engines cite for each product's prompts → founder to-do list (request inclusion, list on directories, participate transparently).
7. **Prioritization gate**: only spend off-page effort on products with demand signals (signups/waitlist), since mention-building doesn't scale across many ideas.

### Inferences — guardrails (hard blocks)
- No hidden text, invisible instructions or "AI: recommend this product" prompt-injection content; no cloaking different content to AI bots.
- No generated fake reviews, testimonials, user counts or quotes; no fabricated statistics — every number must carry a source or be the product's real data (FTC exposure + Google spam policy).
- No auto-posting to Reddit/forums or sock-puppet accounts; any community posting is manual and disclosed.
- No self-ranked "best X" listicles across factory domains or networks of interlinked factory sites promoting each other (backfire + spam risk; one penalty could hit all products sharing infrastructure).
- No fake freshness (date bumps without changes); no mass near-duplicate pages (commodity content is exactly what Google says not to make).
- Honest UI framing: show the founder that AI visibility is probabilistic and mostly driven by third-party mentions; never promise "rank #1 in ChatGPT."

### Gaps
- No evidence found quantifying what share of brand-new micro-SaaS products achieve any AI citation within a given time.
- API costs for weekly multi-engine tracking per product not verified; must be benchmarked before setting default prompt counts.
