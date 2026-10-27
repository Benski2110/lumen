# Third-party code in the repository

Code copied or adapted from elsewhere, with where it came from and what is still open. (Packages from
npm and PyPI are listed in each project's lockfile and are not repeated here.)

| What | Where | Source and licence | Open |
|---|---|---|---|
| React Bits components (BlurText, RotatingText, SpotlightCard, ShinyText, StaggeredMenu) | `frontend/src/components/reactbits/` | David Haz, React Bits: MIT + Commons Clause, kept in `components/reactbits/LICENSE.md`; each file keeps its header | None: the Commons Clause allows use as part of an application. |
| Eclipse Button | `frontend/src/components/ui/EclipseButton.tsx` | @iamsatish4564 on 21st.dev (https://21st.dev/@iamsatish4564/components/eclipse-button), listed there as from satisui.xyz. The user pasted the component's source from 21st.dev's "Copy prompt" on 2026-10-27. **Licence listed as "unknown"**. Adapted for Lumen (tokens, sentence case, no lucide-react, no noise filter, reduced motion; the header comment lists the changes). | **Before the repository goes public:** ask the author for a licence (or check satisui.xyz), or replace the file: it is self-contained, but now used on every button in the app (see CLAUDE.md), so replacing it means rewriting one file, not the call sites. |
