export const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];

type Fields = { phone: string; address: string; birthDate: Date | null; emergencyName: string; emergencyPhone: string };

/** Part du profil déjà remplie par le salarié, en pourcentage. */
export function profileCompletion(user: Fields) {
  const filled = [user.phone, user.address, user.birthDate, user.emergencyName, user.emergencyPhone].filter(Boolean).length;
  return Math.round((filled / 5) * 100);
}
