// The intro splash (the user's design, 2026-10-14): eight semester columns fill block by block
// along a Year 1 to Grad timeline, a star lands on Grad, then "Lumen" rises in and the splash
// fades out (about 3.5 s; a click or any key skips it). Once per browser session.
//
// The markup is static and rendered by React (hidden by default), so hydration always matches.
// INTRO_SCRIPT, right after it, decides before the first paint whether to play: it sets
// data-intro="play" on <html> (like data-theme, which React leaves alone), and removes it when
// the splash ends. Automated browsers (navigator.webdriver: the ui-check scripts) skip it
// unless the URL has ?intro=1, which always plays it. Styles: intro.css.

const COLUMNS = 8;
const LABELS: [string, number][] = [
  ["Year 1", 104],
  ["Year 2", 104],
  ["Year 3", 104],
  ["Year 4", 104],
  ["Grad", 44],
];

const fill = (c: number) => `${(1 + c * 0.075).toFixed(3)}s`;

export default function Intro() {
  const columns = Array.from({ length: COLUMNS }, (_, c) => c);
  return (
    <div id="lumen-intro" className="lumen-intro" aria-hidden>
      <div className="lumen-intro__scene">
        <div className="lumen-intro__cols">
          {columns.map((c) => (
            <div key={c} className="lumen-intro__col">
              {[0, 1, 2].map((r) => (
                <div
                  key={r}
                  className="lumen-intro__block"
                  style={{ animationDelay: `${(0.1 + c * 0.07 + r * 0.06).toFixed(2)}s, ${fill(c)}` }}
                />
              ))}
            </div>
          ))}
          <div style={{ width: 44 }} />
        </div>
        <div className="lumen-intro__track">
          <div className="lumen-intro__line-bg" />
          <div className="lumen-intro__line" />
          {columns.map((c) => (
            <div key={c} className="lumen-intro__cell">
              <div className="lumen-intro__node" style={{ animationDelay: `.05s, ${fill(c)}` }} />
            </div>
          ))}
          <div className="lumen-intro__cell">
            <svg className="lumen-intro__star-svg" viewBox="0 0 64 64" width="40" height="40">
              <circle className="lumen-intro__halo" cx="32" cy="32" r="16" />
              <path
                className="lumen-intro__star"
                d="M32 4 Q35.5 28.5 60 32 Q35.5 35.5 32 60 Q28.5 35.5 4 32 Q28.5 28.5 32 4Z"
              />
            </svg>
          </div>
        </div>
        <div className="lumen-intro__labels">
          {LABELS.map(([label, width]) => (
            <span key={label} style={{ width }}>
              {label}
            </span>
          ))}
        </div>
      </div>
      <div className="lumen-intro__brand">
        <div className="lumen-intro__word">Lumen</div>
        <div className="lumen-intro__tag">AI degree planner</div>
      </div>
    </div>
  );
}

export const INTRO_SCRIPT = `(function(){var h=document.documentElement;try{if(!/[?&]intro=1\\b/.test(location.search)){if(navigator.webdriver||sessionStorage.getItem("lumen.intro.seen"))return}sessionStorage.setItem("lumen.intro.seen","1")}catch(e){}var el=document.getElementById("lumen-intro");if(!el)return;h.setAttribute("data-intro","play");function done(){h.removeAttribute("data-intro")}el.addEventListener("animationend",function(e){if(e.target===el)done()});el.addEventListener("click",done);document.addEventListener("keydown",done,{once:true});setTimeout(done,4500)})();`;

// Plays the splash again on demand, right after signing in: the page does not reload then, so
// INTRO_SCRIPT does not run. Hiding the splash stops its animations, so showing it restarts
// them. Automated browsers skip it, as on first load.
export function playIntro() {
  const h = document.documentElement;
  const el = document.getElementById("lumen-intro");
  if (!el || navigator.webdriver) return;
  const done = () => {
    h.removeAttribute("data-intro");
    clearTimeout(timer);
    el.removeEventListener("animationend", onEnd);
    el.removeEventListener("click", done);
    document.removeEventListener("keydown", done);
  };
  const onEnd = (e: AnimationEvent) => {
    if (e.target === el) done();
  };
  const timer = setTimeout(done, 4500);
  el.addEventListener("animationend", onEnd);
  el.addEventListener("click", done);
  document.addEventListener("keydown", done);
  h.setAttribute("data-intro", "play");
}
