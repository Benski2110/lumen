# 0001 — Technology stack

Date: 2026-10-08 · Status: accepted

Resolves the "to be selected" items in proposal §4.4.

| Area | Choice | Reason |
|---|---|---|
| Backend | FastAPI, Pydantic v2, Python 3.12, uv | As proposed; OpenAPI docs come for free |
| Constraint solver | OR-Tools CP-SAT | Optimizes (credit balance, earliest graduation), not only satisfies; much faster than python-constraint |
| Vector store | pgvector in the existing Postgres | One less service to run; enough for a catalog-sized corpus |
| Embeddings | Local sentence-transformers model | No per-call cost; runs offline |
| LLM | Hosted API, with Ollama as the local fallback | Matches the risk-table mitigation; keep it behind one interface |
| Auth | Local accounts, JWT issued by the users service; roles student/mentor | No dependency on AUI SSO; SSO can be added later |
| Frontend | Next.js 16 (App Router), TypeScript, Tailwind, TanStack Query, dnd-kit | Standard stack; dnd-kit for the drag-and-drop term planner |
| License | To be chosen (MIT suggested) | |

## Addendum, 2026-10-13: Recommendations service

- **Embeddings:** fastembed (ONNX runtime) with BAAI/bge-small-en-v1.5 instead of
  sentence-transformers. Same kind of local model, but no PyTorch (about 2 GB smaller
  Docker image). 384 dimensions, so the pgvector column is `vector(384)`.
- **LLM:** Ollama on the host (user's choice), model `llama3.2:3b` by default
  (`OLLAMA_MODEL`), behind the `LLM` interface in `recommendations/llm.py`. If Ollama is not
  running the advisor still answers from retrieval alone and says `llm_used: false`.
- **Corpus:** one chunk per course that has a catalog description; each recommendation
  cites the catalog page. Courses without catalog text are left to the "Still needed" list.
- **Audit filter:** candidates are only the courses the audit service marks ready for the
  semester; model output is whitelisted, and the plan with the picks added is validated by
  the audit service before anything is returned.


## Addendum, 2026-10-22: a hosted model replaces Ollama

- **LLM:** a hosted model through the OpenAI-compatible chat API (`HostedLLM` in
  `recommendations/llm.py`): Groq's free tier, `openai/gpt-oss-120b` by default (`LLM_URL`,
  `LLM_MODEL`, `LLM_API_KEY`; any compatible provider works). Ollama is removed (user's choice):
  `llama3.2:3b` was the main limit on Ask Lumen's accuracy, answered in 6-11 s, and took about
  2 GB of the laptop's 8 GB. This is the "hosted API" of the original row above.
- **Privacy:** the model receives the student's plan (courses, grades, program) and catalog
  text, never their name or ID; the Ask Lumen page says so. Groq states it does not train on
  API data and keeps none by default (console.groq.com/docs/your-data, read 2026-10-22).
- **Limits:** the free tier allows about 1,000 requests and 200,000 tokens a day (enough for
  demos and mentor testing, roughly 60-70 questions a day). A refused or failed request is
  `LLMUnavailable`, so the advisor falls back to retrieval as before; no key at all means the
  same.
