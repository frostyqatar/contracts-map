# Contracts Map

A study map of contracts: 437 concepts across 6 divisions, from what makes an agreement legally binding (offer, acceptance, consideration, intention, capacity) through terms, interpretation and drafting, performance, breach and remedies, excuses and discharge, to commercial contract types, dispute resolution and contract management. Every concept has a plain-English definition and a worked example.

Live map: https://frostyqatar.github.io/contracts-map/

Study deck (all 437 concepts as a scroll-through slide deck, one concept per slide, each with a location graph, definition and worked example): https://frostyqatar.github.io/contracts-map/slides.html

## Divisions

1. **Contract Foundations** (73) — what a contract is, common law vs civil law and international sources (UCC, CISG, UNIDROIT, lex mercatoria), freedom and limits of contract, classifying contracts, the contract lifecycle, and the parties.
2. **Formation and Validity** (81) — offer and acceptance, consideration and deeds, intention, certainty and formalities, capacity, vitiating factors (misrepresentation, mistake, duress, undue influence, unconscionable bargain), illegality, and privity/assignment/novation.
3. **Terms, Interpretation and Drafting** (76) — express and implied terms, warranties, conditions and innominate terms, interpretation canons, exemption and boilerplate clauses, drafting and negotiation, signing and execution.
4. **Performance, Breach and Remedies** (68) — performance, breach, repudiation and termination, damages (expectation, reliance, consequential, liquidated), mitigation and remoteness, equitable remedies (specific performance, injunction, rescission, rectification, quantum meruit), and remedy limits.
5. **Excuses, Discharge and Defences** (59) — discharge by performance/agreement/breach/frustration, frustration and impossibility, force majeure and hardship clauses, estoppel and fairness, rescission and restitution.
6. **Commercial Contracts and Practice** (79) — sale of goods, services, distribution, franchise, agency, licensing, lease, loan, guarantee, construction, software and SaaS; consumer and standard-form contracts; commercial clauses; dispute resolution; international trade contracts; contract management and risk.

## Files

- `index.html` — the site (self-contained: inline CSS, JS, data and embedded IBM Plex Sans).
- `Contracts_Map_Explorer.html` — identical shipped copy of `index.html`.
- `slides.html` — self-contained scroll-snap study deck: 437 slides (one per node, depth-first tree order), per-division colour chapters, location graph on every section/concept slide, print CSS for one 9:16 slide per page.
- `contracts-map-slides.pdf` — the same deck as a 437-page vector PDF (405 × 720 pt, 9:16), ready for phone reading in Telegram.
- `src/outline.json`, `src/tree.json` — outline and 437-node tree (`id`, `name`, `parent`, `depth`, `children`).
- `src/content-part1.json` … `src/content-part6.json` — 437 `{d, e}` definition + example entries keyed by node id (one part per division).
- `src/build-map.mjs`, `src/build-deck.mjs` — builders for `index.html` and `slides.html`.
- `src/check-content.mjs`, `src/check-map.mjs`, `src/check-deck.mjs` — content, map and deck gates.
- `src/deck-pdf.mjs` — prints `slides.html` to `contracts-map-slides.pdf` via headless Chrome.
- `assets/fonts/` — `ibm-plex-sans-latin.woff2`, `source-serif-4-latin-wght-normal.woff2`, `source-serif-4-latin-wght-italic.woff2`.

## Rebuild

```powershell
node src/check-content.mjs
node src/build-map.mjs --ship
node src/check-map.mjs --shots
node src/build-deck.mjs
node src/check-deck.mjs --shots
node src/deck-pdf.mjs
```
