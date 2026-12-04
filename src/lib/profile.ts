export const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];

export const GENDERS = ["Femme", "Homme", "Autre"];

type Fields = { phone: string; address: string; birthDate: Date | null; emergencyName: string; emergencyPhone: string; personalEmail: string; nationality: string; idNumber: string };

/** Les champs attendus de chacun. Le reste (genre, groupe sanguin, antécédents, deuxième contact) est facultatif. */
const EXPECTED: [keyof Fields, string][] = [
  ["phone", "téléphone"],
  ["address", "adresse"],
  ["birthDate", "date de naissance"],
  ["emergencyName", "personne à prévenir"],
  ["emergencyPhone", "téléphone d'urgence"],
  ["personalEmail", "e-mail personnel"],
  ["nationality", "nationalité"],
  ["idNumber", "numéro d'identité"],
];

/** Ce qu'il reste à remplir dans le profil. */
export const profileMissing = (user: Fields) => EXPECTED.filter(([key]) => !user[key]).map(([, label]) => label);

/** Part du profil déjà remplie par le salarié, en pourcentage. */
export function profileCompletion(user: Fields) {
  return Math.round(((EXPECTED.length - profileMissing(user).length) / EXPECTED.length) * 100);
}
