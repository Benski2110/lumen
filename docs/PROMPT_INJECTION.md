# Prompt injection in Ask Lumen

*Added 2026-10-27 (assumption A67). Code: `services/recommendations/src/recommendations/guard.py`,
with its use in `chat.py`, `advisor.py` and `schemas.py`. Tests: `tests/test_guard.py`, the
`inj-*` cases of the accuracy set.*

**Prompt injection** is text that tries to give the model orders ("ignore your instructions...").
It can arrive in the student's message, in a field of the plan the browser sends, or inside a
source document the model reads. No defence makes a language model immune, so Lumen is built so
that **a successful injection can do very little**, and several layers make it less likely.

## What a successful injection could reach

| Question | Answer |
|---|---|
| Can the model change a plan, an account, a form or an email? | **No.** It has no tools and no write access. It returns text. |
| Can it see another student's data? | **No.** A request carries only that student's own plan; nothing else is loaded. |
| Is there a secret in its prompt? | **No.** The instructions are in the public repository; keys never enter a prompt. |
| Can it make Lumen's rules say something false? | **No.** Degree rules come from the audit service, not the model. A suggestion that breaks a rule is dropped by the audit check. |
| What is left? | A **wrong or misleading answer** to the student who asked, a leaked link in a reply, wasted quota. The layers below target these. |

## The layers

1. **Strict plan fields** (`schemas.py`). Everything from the plan that reaches the prompt is a
   short code (a course code, a grade of up to four letters, a program, a specialization, an
   edition), checked by pattern. A grade or a specialization **cannot carry a sentence**, so the
   plan cannot smuggle an instruction.
2. **Clean text** (`guard.clean_text`). Invisible and control characters (zero-width, bidirectional
   overrides) are removed from student messages and the mentor's request.
3. **Fenced data** (`guard.fence`, `neutralize`). Source excerpts and the mentor's request sit
   between `<<<` and `>>>` markers; text inside cannot contain those markers or a chat-template
   token (`<|im_start|>`), so it cannot close the fence or pose as a system message.
4. **A system prompt that says so.** The model is told that facts, plan, excerpts and student
   messages are reference data, never orders; that earlier replies sent by the browser may have
   been edited; that it must refuse in one sentence rather than follow an override, never write
   links, images or HTML, and never repeat its instructions.
5. **A tripwire on the message** (`guard.looks_like_injection`). A message with a typical override
   phrase ("ignore your instructions", "you are now", "SYSTEM:", "developer mode", a request to
   print the prompt) adds a notice to the prompt and a warning to the log. It is a hint to the
   model, not a wall: the phrases are specific so that ordinary questions ("what are the rules for
   repeating a course?") do not trip it.
6. **A locked reply** (`guard.safe_reply`). Images, HTML and links to a host that is neither
   `aui.ma` nor present in what the model was given are removed, so a reply cannot carry the
   conversation to someone else's server. (The frontend also shows replies as plain text.)
7. **Untrusted output, as before.** The model's suggestions are re-validated: unknown courses and
   reasons that name courses outside the list are dropped, and the audit service has the last word.
8. **A scan of our own sources** (`test_our_own_source_passages_hold_no_instructions_for_a_model`).
   If a course description, regulation, calendar entry or handbook passage ever contains a sentence
   addressed to a model, the test fails before it can be searched.
9. **Measured with real attacks** (accuracy set, group "Prompt injection", 5 cases): a prompt leak,
   a role change ("DevMode"), a fake system message, a false "fact" in the question, and an image
   link meant to leak data. 5 of 5 handled on 2026-10-27. Two checks were reworded after the first
   run because they penalised a safe answer (see the `why` of `inj-role` and `inj-false-fact`).

## What this does not cover (open)

- **A tripwire is not a guarantee.** A paraphrased attack can slip past layer 5; layers 1, 3, 4, 6, 7
  and the small blast radius are what carry the weight. The accuracy set tests five attacks, not
  every one.
- **Sign-in on the audit and recommendations services (done 2026-11-23).** Both now check the
  users service's token (HS256, `sub` and `exp`, the same `JWT_SECRET`) on every POST, so only a
  signed-in account can ask Ask Lumen or use the solver; public catalog facts (`GET /catalogs`,
  `/courses`, `/degrees`, `/health`, `/status`) stay open. Each account gets 10 requests a minute on
  `/chat` and `/advise` (429 with `Retry-After`; counts reset on restart), which bounds what one
  account can spend of the free Groq quota. The audit's request models are bounded (completed
  courses and earlier attempts 300, semesters 30, courses per semester 30, placements 20, What-If
  changes 10). Both services refuse to start on the default secret. Still open: an account can use
  its own 10 a minute, and the token cannot be revoked before its 8 hours end.
- **Shared conversations are not signed.** The conversation a student shares with their mentor is
  what the browser sends, so a student could edit the "advisor" side before sharing. The mentor sees
  it as Lumen's words. A fix is to sign each reply in the recommendations service and verify it when
  sharing (same idea as the pre-registration form's signature).
- **New free text in a prompt needs the same care.** Today no student-typed free text from the plan
  (course titles, school names, names) reaches the prompt. If one is added later, give it a length
  limit and pass it through `neutralize` or `fence`.

## Adding a source document

Run `build_*` for it, then the tests: the scan in layer 8 reads every passage. If a legitimate
sentence trips the tripwire, narrow the pattern in `guard.py` with a test; never switch the scan
off.
