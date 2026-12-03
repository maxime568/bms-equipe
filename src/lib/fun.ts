/** Faits insolites que chacun peut renseigner dans son profil. Tout est facultatif et visible des collègues. */
export const FUN_FACTS = [
  { key: "funFilm", mine: "Mon film ou ma série préférée", theirs: "Son film ou sa série préférée", about: (name: string) => `Le film ou la série préférée de ${name}` },
  { key: "funMusic", mine: "Ma musique préférée", theirs: "Sa musique préférée", about: (name: string) => `La musique préférée de ${name}` },
  { key: "funTalent", mine: "Mon talent caché", theirs: "Son talent caché", about: (name: string) => `Le talent caché de ${name}` },
  { key: "funFact", mine: "Une anecdote fun sur moi", theirs: "Une anecdote fun", about: (name: string) => `Une anecdote sur ${name}` },
  // Rangé dans l'ancienne colonne « funPlace », restée vide.
  { key: "funPlace", mine: "Un truc que personne ne sait sur moi", theirs: "Ce que personne ne savait", about: (name: string) => `Ce que personne ne savait sur ${name}` },
] as const;

export type FunKey = (typeof FUN_FACTS)[number]["key"];
export const FUN_SELECT = { funFilm: true, funMusic: true, funTalent: true, funFact: true, funPlace: true } as const;
