/** Faits insolites que chacun peut renseigner dans son profil. Tout est facultatif et visible des collègues. */
export const FUN_FACTS = [
  { key: "funFood", mine: "Mon plat préféré", theirs: "Son plat préféré", about: (name: string) => `Le plat préféré de ${name}` },
  { key: "funFilm", mine: "Mon film ou ma série préférée", theirs: "Son film ou sa série préférée", about: (name: string) => `Le film ou la série préférée de ${name}` },
  { key: "funMusic", mine: "La musique que j'écoute en boucle", theirs: "Sa musique du moment", about: (name: string) => `Ce que ${name} écoute en boucle` },
  { key: "funTalent", mine: "Mon talent caché", theirs: "Son talent caché", about: (name: string) => `Le talent caché de ${name}` },
  { key: "funFact", mine: "Une anecdote fun sur moi", theirs: "Une anecdote fun", about: (name: string) => `Une anecdote sur ${name}` },
] as const;

export type FunKey = (typeof FUN_FACTS)[number]["key"];
export const FUN_SELECT = { funFood: true, funFilm: true, funMusic: true, funTalent: true, funFact: true } as const;
