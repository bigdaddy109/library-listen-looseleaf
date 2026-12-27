import type { CSSProperties } from "react";
import type { SceneName } from "./scenes";
import flowers from "./assets/library/flowers.webp";
import dawnPhone from "./assets/library/player-phone-dawn.webp";
import nightPhone from "./assets/library/player-phone-night.webp";
import dawnWide from "./assets/library/player-wide-dawn.webp";
import nightWide from "./assets/library/player-wide-night.webp";
import roofPhone from "./assets/library/roof-phone-lit.webp";
import roofPhoneQuiet from "./assets/library/roof-phone-quiet.webp";
import roofWide from "./assets/library/roof-wide-lit.webp";
import roofWideQuiet from "./assets/library/roof-wide-quiet.webp";

const files = import.meta.glob<string>("./assets/library/*-{dusk,low,full}.webp", { eager: true, import: "default" });
const scene = (name: SceneName, state: "dusk" | "low" | "full") => files[`./assets/library/${name}-${state}.webp`];

/** Same width as the CSS that switches the layout. */
const WIDE = "(min-width: 700px)";

/**
 * A book's window. Not heard yet: the room at dusk. Started: a cold light is on, and it
 * fills the room as the book goes on. Finished: the whole room is lit and the ivy flowers.
 */
export function Window({ name, heard, finished = false }: { name: SceneName; heard: number | null; finished?: boolean }) {
  const light = finished ? 1 : heard == null ? 0 : Math.min(1, Math.max(0, heard)) ** 0.8;
  const state = finished ? "finished" : heard == null ? "new" : "started";
  return (
    <span className="ll-window" data-window={name} data-state={state} style={{ "--light": light } as CSSProperties} aria-hidden="true">
      {heard == null && !finished ? (
        <img src={scene(name, "dusk")} alt="" decoding="async" loading="lazy" />
      ) : (
        <>
          <img src={scene(name, "low")} alt="" decoding="async" loading="lazy" />
          <img src={scene(name, "full")} alt="" decoding="async" loading="lazy" style={{ opacity: light }} />
        </>
      )}
      {finished ? <img src={flowers} alt="" decoding="async" loading="lazy" /> : null}
    </span>
  );
}

export function RoofPicture({ lit }: { lit: boolean }) {
  return (
    <picture>
      <source media={WIDE} srcSet={lit ? roofWide : roofWideQuiet} />
      <img src={lit ? roofPhone : roofPhoneQuiet} alt="" className="ll-roof-picture" />
    </picture>
  );
}

/** The two of them on the hill. `morning` goes from 0, night, to 1, sunrise. */
export function PlayerSky({ morning }: { morning: number }) {
  return (
    <div className="ll-sky" aria-hidden="true" data-morning={morning.toFixed(2)}>
      <picture>
        <source media={WIDE} srcSet={nightWide} />
        <img src={nightPhone} alt="" draggable={false} />
      </picture>
      {morning > 0 ? (
        <picture style={{ opacity: morning }}>
          <source media={WIDE} srcSet={dawnWide} />
          <img src={dawnPhone} alt="" draggable={false} />
        </picture>
      ) : null}
    </div>
  );
}
