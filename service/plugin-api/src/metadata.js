// What every metadata plugin does the same way (Agent Note
// 2026-10-25-metadata-plugins): read what a Subject says the item is, and
// score a record's names, year, and runtime against it.

// Titles compared without case, punctuation, or spaces.
export const fold = (text) => String(text ?? "").normalize("NFKC").toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, "");

// How well `names` fit `own`: 1 for the same name, 0.75 for one inside the
// other. Names shorter than `minLength` once folded are not compared.
export function nameScore(names, own, { minLength = 2 } = {}) {
  let best = 0;
  for (const name of names.map(fold).filter((value) => value.length >= minLength)) {
    for (const other of own.map(fold).filter(Boolean)) {
      if (name === other) best = 1;
      else if (other.length > 2 && name.length > 2 && (other.includes(name) || name.includes(other))) best = Math.max(best, 0.75);
    }
  }
  return best;
}

// What the item says it is: the model's identity, else the parser's hints.
export function wanted(subject) {
  const identity = subject.identity;
  if (identity && identity.kind !== "other") {
    const show = identity.show ?? {};
    const names = identity.kind === "movie" ? [identity.originalTitle, identity.title] : [show.originalTitle, show.title];
    return {
      kind: identity.kind === "movie" ? "movie" : "episode",
      names: [...new Set([...names, ...(subject.hints?.titles ?? [])].filter(Boolean))],
      year: identity.kind === "movie" ? identity.year : show.year,
      season: identity.season,
      episode: identity.episode,
    };
  }
  const hints = subject.hints ?? { titles: [] };
  const kind = hints.kind === "movie" || (hints.season == null && hints.episode == null && hints.kind !== "episode") ? "movie" : "episode";
  return { kind, names: hints.titles, year: hints.year ?? null, season: hints.season ?? (hints.episode != null ? 1 : null), episode: hints.episode ?? null };
}

// Within `share` of the record's runtime, or null when either is unknown.
export const lengthFits = (seconds, minutes, share) => (seconds > 0 && minutes > 0 ? Math.abs(seconds - minutes * 60) <= minutes * 60 * share : null);
export const yearOf = (date) => (typeof date === "string" && /^\+?\d{4}/.test(date) ? Number(date.replace(/^\+/, "").slice(0, 4)) : null);
export const stripHtml = (html) => (typeof html === "string" ? html.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, "\"").replace(/&#39;/g, "'").trim() || null : null);
export const roundConfidence = (value) => Math.round(Math.min(Math.max(value, 0), 0.97) * 100) / 100;

// How sure a record is from its name: the same name is a match, a name that
// only contains the other (a sequel, an OAD, a spin-off) is a candidate
// for the owner to choose, never applied by itself.
export const nameConfidence = (score) => (score >= 1 ? 0.85 + 0.1 * Math.min(score, 1.05) : 0.7);
