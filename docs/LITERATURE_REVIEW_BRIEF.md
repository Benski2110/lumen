# Literature review brief: Lumen

Upload or paste this file at the start of a new chat. It explains the project so the
assistant can help find and organise sources for the capstone literature review.

> **To the assistant:** I am writing the literature review for the capstone project
> described below. Help me find relevant, citable sources: peer-reviewed papers,
> conference proceedings, books and reputable reports. **Only cite sources that
> really exist.** Give full bibliographic details and a DOI or URL so I can check
> each one. If you are unsure whether a source exists, say so rather than guessing.
> For each source, write 2–3 sentences on what it contributes and which theme below it
> supports.

## Fill in before starting

- Citation style required: `___` (e.g. IEEE, APA 7)
- Target length of the review: `___`
- Deadline: `___`
- Sources already cited in my proposal: `___` (list them so they are not repeated)

## The project

**Lumen** is a degree-planning and audit tool for the peer mentors at the Center for
Learning Excellence (CLE) at **Al Akhawayn University in Ifrane (AUI), Morocco**. AUI
is an English-language, American-style liberal-arts university. The tool is a senior
capstone project in Computer Science, Fall 2026.

**Problem.** Students plan their degrees across many terms. Peer mentors at the CLE
help them check these plans by hand against the academic catalog. That work is slow
and error-prone. The rules are complex: prerequisites with OR alternatives and minimum
grades, corequisites, classification requirements (e.g. Junior standing), credit-load
limits per term, choice lists, and five specializations. A mistake can delay
graduation.

**Scope.** The whole B.Sc. in Computer Science (134 credits) and all five
specializations: Advanced Computer Science, Artificial Intelligence, Big Data
Analytics, Computer Systems, and Software Engineering. The rules come from the AUI
Academic Catalog 2024-2025.

**Users.** Peer mentors (primary) and students. All output is advisory; official
advisors confirm.

## What the system does (technical approach)

1. **Rule-based degree audit.** Courses and prerequisites are modelled as a graph
   (NetworkX), and prerequisites as AND/OR expression trees. A validator checks a
   multi-term plan and reports each violation with an explanation, along with progress
   toward each requirement group.
2. **Plan generation and repair with constraint programming.** Google OR-Tools
   CP-SAT builds a full plan that meets every rule and graduates as early as possible
   with balanced credit loads. It can also repair a broken plan while moving as few
   courses as possible. A "What-If" feature re-plans for scenarios such as switching
   specialization or failing a course.
3. **AI recommendations with retrieval-augmented generation (RAG).** Catalog and
   course material are embedded into a vector store (pgvector). An LLM answers
   advising questions with citations to the catalog. Every suggestion is filtered
   through the audit engine, so it never recommends a course the student cannot take.
4. **Web app and architecture.** A Next.js planner with drag-and-drop terms and live
   validation, and a mentor dashboard. Three Python FastAPI microservices (audit,
   users, recommendations), PostgreSQL and Redis caching, run with Docker Compose.
5. **Evaluation (planned).** Sessions with CLE peer mentors (usability and
   usefulness). Audit correctness compared against CLE reference audits. Load tests
   with Locust, targeting a 95th-percentile validation time of 200 ms or less.

## Themes the review should cover

1. **Academic advising and peer mentoring in higher education.** Effect on
   retention, time to degree and student success. Peer versus professional advising.
   Context in the MENA region and Morocco, if any exists.
2. **Degree audit and academic planning systems.** Commercial systems (for example
   Ellucian Degree Works, Stellic, uAchieve) and research prototypes. Their
   limitations, and how institutions use them.
3. **Curriculum modelling and prerequisite graphs.** Curricular analytics and
   curricular complexity (for example Heileman et al.'s Curricular Analytics work),
   prerequisite networks, and representing degree requirements formally.
4. **Optimisation for course and degree planning.** Constraint programming, integer
   linear programming and SAT approaches to multi-term plan generation and
   time-to-degree optimisation. How this differs from timetabling.
5. **Course recommender systems in education.** Collaborative and content-based
   methods, constraint-aware recommendation, and explainability and trust in
   recommendations.
6. **LLMs and RAG for academic advising.** RAG (Lewis et al., 2020), hallucination
   and grounding, citation of sources, LLM chatbots in higher-education advising,
   and the risks of AI advice. Why hybrid symbolic + LLM systems (rule engine guarding
   the LLM) are attractive.
7. **Decision-support and human-in-the-loop design.** Tools that support advisors
   rather than replace them, explainable validation messages, and usability evaluation
   methods (e.g. SUS, think-aloud studies).
8. **Software engineering background (light coverage).** Microservice architecture,
   caching and performance testing for web systems. Only what is needed to justify the
   design.

## Search keywords

degree audit system; academic planning tool; degree planner constraint programming;
course sequencing optimization; time-to-degree; curricular analytics; curricular
complexity; prerequisite network; course recommender system higher education;
constraint-based recommendation; academic advising chatbot; LLM academic advising;
retrieval-augmented generation education; hallucination grounding citations;
peer mentoring higher education outcomes; academic advising retention;
explainable recommendation; human-in-the-loop decision support; System Usability Scale.

## What I need from you

- A list of strong sources for each theme, recent where possible (roughly 2015 onward,
  with older foundational work where it matters).
- Gaps in the literature that Lumen addresses, for example: few tools combine
  rule-exact audits, optimised plan generation and LLM advice that is checked
  against the rules, and few target peer mentors or North African universities.
- A suggested structure for the review chapter.
- Comparison tables of existing systems against Lumen's features when useful.
