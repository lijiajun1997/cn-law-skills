# cn-law-skills

[![npm](https://img.shields.io/npm/v/cn-law-skills.svg)](https://www.npmjs.com/package/cn-law-skills)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![DSH](https://img.shields.io/badge/DSH-%E2%89%A50.3.0--rc.3-informational.svg)](https://github.com/lijiajun1997/cn-law-skills)
[![corpus](https://img.shields.io/badge/corpus-2%2C220%20statutes%20%2F%2075%2C444%20articles-informational.svg)](https://github.com/lijiajun1997/cn-law-skills)

**China law toolkit** — a single DeepSeek Harness plugin that bundles four things:

| | What you get |
|---|---|
| **Skills** | Statute search and citation verification, contract review, litigation, legal research, drafting, calculation, evidence organization, international law index (10), plus 4 workbench skills |
| **Statute tools** | `law_search` / `law_lookup` / `law_verify` / `law_review` / `law_calc` / `law_status` / `law_evidence` — called directly by the agent |
| **Lawyer workbench** | Sidebar panel: matters, progress, tasks, deadline ledger, documents, research, notes and time across conversations; team profiles and assignment |
| **Lawyer assistant mode** | Choose it when starting a session: strict, evidence-based, non-overreaching conduct rules with tool guardrails; outbound network disabled by default |

Ships with **2,220 statutes / 75,444 articles** — fully offline, no database
subscription, no API key. The GitHub repository includes the seed data so the
corpus is ready out of the box; the npm package omits it to keep the download
small — build the local database following the import paths in the
[cn-law-corpus skill](assets/cn-law-corpus/SKILL.md).

[中文](README.zh.md) | English

---

## Skills

| Skill | What it does |
|---|---|
| `cn-law-corpus` | Local statute search, exact article lookup, in-force check, **citation verification** |
| `cn-law-practice` | Practice entry point: scenario routing, collaboration map, general red lines |
| `cn-law-core` | Shared foundation: evidence grading, reasoning method, time limits, document formatting |
| `cn-law-contract` | Contract review and drafting: 7-step workflow, 8-dimension rubric, revision guidance |
| `cn-law-litigation` | Civil litigation: procedure check, claim elements, burden of proof, deadlines |
| `cn-law-research` | Legal research: search questions, sufficiency check, research reports |
| `cn-law-drafting` | Legal document drafting: six-state fill-in, formatting rules, pre-delivery check |
| `cn-law-calc` | Deterministic calculation: interest, overtime, liquidated damages, limitation periods, deadline ledger |
| `cn-law-evidence` | Evidence organization: document parsing and OCR, classification, element-to-evidence gap analysis, evidence lists / index / bundle, cross-examination notes |
| `cn-law-patent` | Patent practice: disclosure drafting, application documents, search, reading, office-action drafts, portfolio layout, claim charts |
| `cn-law-international` | Foreign-law resource index: official sources and usable projects by jurisdiction |

**Workbench skills**: `lawyer-workbench` (workbench manual), `lawyer-assistant-mode`
(conduct rules), `lawyer-team` (team and assignment), `lawbench-data` (JSON protocol).

Knowledge layer: 60 reference files (element trees, clause library, deadline tables,
calibration tables, cause-of-action rule cards for 30 causes) plus 7 structured CSV tables.

---

## Install

**Plugins → Add plugin → choose this directory**, or:

```bash
dsh plugin install cn-law-skills
```

From GitHub:

```bash
git clone https://github.com/lijiajun1997/cn-law-skills
dsh plugin install ./cn-law-skills
```

After install: the skills appear in the session skill catalog; tools are called
directly by the agent; the sidebar gains a “律师工作台” panel; new sessions can
choose the “律师助手” preset.

---

## How it works

```
User: what are the risks in this contract?
  ↓ cn-law-practice routes → cn-law-contract
  ↓ cn-law-core supplies discipline (loaded once)
  ↓ read contract-review-workflow.md + clause-library/_index.md
  ↓ law_lookup verifies article numbers (or law_search to find provisions)
  ↓ output: issue list + dual-axis rating + revision advice
  ↓ user wants a formal opinion → cn-law-drafting → law_review pre-delivery check
```

**Three rules**

1. Each conclusion is settled in one place — drafting does not rewrite earlier
   conclusions; problems go back to the previous step.
2. Article numbers come only from the statute corpus — use `law_lookup` to fetch
   the text; never cite from memory.
3. Run the pre-delivery check once — `law_review` is the single checkpoint.

---

## Tools

Statute queries run on Node's built-in sqlite (`node:sqlite`) with no subprocess;
the remaining scripts use only the Python standard library, no `pip install`.

| To do this | Call |
|---|---|
| Search statutes by keywords | `law_search(query, limit?)` |
| List a statute's chapters | `law_outline(doc)` |
| Multiple choice: check each option against the corpus | `law_option_check(options)` |
| Fetch an article by law name + number, check it is in force | `law_lookup(doc, article, asOf?)` |
| Check citations in an analysis for defects | `law_verify(text, asOf?)` |
| Pre-delivery check (placeholders / missing source tags / overreach / missing scope) | `law_review(text)` |
| Period, interest, deadline ledger | `law_calc(action, …)` |
| Corpus size, sources, alias resolution, version history | `law_status(action, …)` |
| Organize evidence | `law_evidence(action, …)` |
| Workbench: matters / records / team / bulk import | `lawbench_matter` / `lawbench_record` / `lawbench_team` / `lawbench_data` |
| Workbench: verify an article and record it under the matter | `lawbench_verify(action, …)` |

Only a few cases need running a command yourself:

```bash
# Court document formatting check (parameters must be checked against the court's template)
python assets/cn-law-practice/scripts/doc_format_checks.py --mode docx draft.docx

# Word comments / template execution / redaction (see cn-law-practice references)
python assets/cn-law-practice/scripts/docx_comments.py add contract.docx findings.json -o contract_commented.docx
python assets/cn-law-practice/scripts/apply_docx_template.py template.docx output.docx --replacements-json values.json
python assets/cn-law-practice/scripts/docx_redact.py redact contract.docx -o contract_redacted.docx --map mapping.json

# When the corpus database is missing (npm package ships without seed data)
python assets/cn-law-corpus/scripts/cnlaw.py seed
```

> Once the corpus database exists, plugin activation seeds `corpus.db` into a
> persistent cache (`DSH_HOME\cn-law-corpus-cache\`). Reinstalling or upgrading
> the plugin then restores the corpus automatically — the manual step above is
> only needed on a first install (empty cache).

---

## What it does not cover

Case law and judgment search, company registration verification, local court
practice variations, real-time regulatory updates, conflict-of-interest checks,
timekeeping/billing, and law-firm management.

**Principle: mark it “pending verification” rather than pretend.**

---

## License

Code is MIT. The bundled corpus is public-domain statutory text (Article 5 of the
Copyright Law of the PRC). See [NOTICE.md](NOTICE.md) for sources and licenses.

## Development

```bash
python tools/audit.py .                    # quality audit
python tools/tests/test_skill_links.py     # skill collaboration
python tools/tests/test_content_parity.py  # knowledge layer structure
python tools/build-registry.py --check     # skill registry in sync with SKILL.md
node tools/verify-bundle.mjs               # bundle self-check
node tools/tests/test_corpus.mjs           # corpus layer (Node vs Python)
node tools/tests/test_tools.mjs            # statute tools
node tools/tests/test_workbench.mjs        # workbench ↔ skills/corpus integration
```
