import { sectionName, type Plan } from "../../lib/music";

/**
 * Section names as the widgets show them. Repeats get numbers ("Chorus 1", "Chorus 2"),
 * so every control in a widget has its own accessible name for the UI SDK to find.
 */
export function displayNames(plan: Plan) {
  const base = plan.chunks.map(({ text }) => sectionName(text));
  const seen = new Map<string, number>();
  return base.map((name) => {
    if (base.filter((other) => other === name).length === 1) return name;
    const n = (seen.get(name) ?? 0) + 1;
    seen.set(name, n);
    return `${name} ${n}`;
  });
}

export function lowerNames(plan: Plan) {
  return displayNames(plan).map((name) => name.toLowerCase());
}

/** Find one section by what the user typed. An exact name wins; a bare "chorus" with two choruses asks back. */
export function findSection(plan: Plan, query: string) {
  const all = displayNames(plan);
  const q = query.trim().toLowerCase();
  const exact = all.findIndex((name) => name.toLowerCase() === q);
  if (exact >= 0) return { index: exact, name: all[exact] };
  const loose = all.flatMap((name, index) => name.toLowerCase().split(/\W+/).includes(q) ? [{ index, name }] : []);
  if (loose.length > 1) {
    throw new Error(`There are ${loose.length} ${q} sections: ${loose.map(({ name }) => name).join(", ")}. Say which one, like “${loose[1].name.toLowerCase()}”.`);
  }
  if (!loose[0]) throw new Error(`There is no “${q}” section. This arrangement has ${lowerNames(plan).join(", ")}.`);
  return loose[0];
}

/**
 * UI SDK refs, scoped to one widget. Each arrangement is a labelled <section>, so a path like
 * "Arrangement 2 > Intro duration" only reaches that widget's control, whatever else is in the feed.
 */
export const region = (arrangement: number) => `Arrangement ${arrangement}`;
export const refs = {
  duration: (arrangement: number, section: string) => `${region(arrangement)} > ${section} duration`,
  styles: (arrangement: number, section: string) => `${region(arrangement)} > ${section} styles`,
  sections: (arrangement: number) => `${region(arrangement)} > Sections`,
  playback: (arrangement: number, take: number) => `${region(arrangement)} > Take ${take} playback`,
  takes: (arrangement: number) => `${region(arrangement)} > Takes`,
};

/** "the intro", but "verse 2" for numbered names. */
export const theName = (name: string) => (/\d$/.test(name) ? name.toLowerCase() : `the ${name.toLowerCase()}`);
