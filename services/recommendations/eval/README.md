# Ask Lumen accuracy sets

Two sets of questions measure Ask Lumen. Both are run against the running stack with a real model.

| Set | File | Written by | Run with | Report |
|---|---|---|---|---|
| Main | `cases.yaml` | the developer, with fixes made while looking at it | `make eval-ask` | `docs/eval/ask-lumen.md` |
| Held-out | `cases_heldout.yaml` | peer mentors | `uv run python eval/run.py --set heldout` | `docs/eval/ask-lumen-heldout.md` |

The main set is optimistic: Ask Lumen was improved until it passed those questions. The held-out set
is the honest figure, because nobody has tuned anything against it.

## Rules for the held-out set

1. Peer mentors write the questions, not the developer and not an AI.
2. Nobody reads them while changing prompts, retrieval or data.
3. After a held-out run, a failure may lead to a new, different question in the main set. It never
   leads to a fix aimed at the held-out question itself.
4. A check is never loosened to raise a score.
5. No question may also appear in `cases.yaml` (a test compares them).
6. Aim for about 100 questions: 5 from each of about 20 peer mentors. Each question costs about
   5,000 tokens and the model's free allowance is 200,000 tokens in a rolling 24 hours, so about 40
   questions a day: a full run takes about three days with `--resume` (it asks only the questions still
   unanswered). Run it when nothing else needs the allowance.

## Forms for the mentors

Two PDF forms go with this set (made 2026-11-20, kept by the owner, not in the repository):

- **Question form**, 5 blocks (one page) for each mentor, one block per question: the question as a student would ask it; what a correct
  answer must say; what it must not say; the catalog or handbook page; optionally the program and year
  of the student asking.
- **Evaluation form** for the mentor session: for each Ask Lumen reply, was it correct, was it useful,
  would you be comfortable with a student reading it, and a comment.

The developer turns each filled question block into one entry of `cases_heldout.yaml` without changing
its meaning, and keeps the mentor's wording of the question. The evaluation forms are kept with the
report and quoted in the final report as the mentors' judgement.
