/** Les dix valeurs BMS. Un bravo se rattache à une valeur, et chaque valeur a son totem. */
export const VALUES = [
  { key: "RESPONSABLE", label: "100 % Responsable", color: "#4a2260", hint: "Assumer ses actions et ses erreurs, sans chercher de coupable." },
  { key: "EXIGENCE", label: "Exigence Bienveillante", color: "#c0447f", hint: "Demander le meilleur, avec respect et bienveillance." },
  { key: "EXTRA_MILE", label: "Extra Mile", color: "#ff9838", hint: "Aller plus loin que ce qui est attendu." },
  { key: "RESOURCEFUL", label: "Resourcefulness", color: "#2f80c2", hint: "Trouver des solutions ingénieuses, même avec peu de moyens." },
  { key: "TEAM_PLAYER", label: "Team Player", color: "#0fa89b", hint: "Jouer collectif et valoriser les contributions de chacun." },
  { key: "FAYA", label: "Met La Faya", color: "#ee4c74", hint: "Work hard, play hard : la performance et le fun." },
  { key: "ANOU_APRAN", label: "Anou Apran", color: "#7c5cd6", hint: "Apprendre, tester et s'améliorer chaque jour." },
  { key: "HAKUNA", label: "Hakuna Banana", color: "#d9a514", hint: "Rester positif et souriant face aux défis." },
  { key: "COPY", label: "Copy With Pride", color: "#5b8c3a", hint: "S'appuyer sur ce qui marche déjà, et le partager." },
  { key: "HUMBLICIOUS", label: "Humblicious", color: "#b0702a", hint: "Des standards élevés et un ego mesuré." },
];

export const KUDO_KINDS = VALUES;
export const valueOf = (key: string) => VALUES.find((v) => v.key === key);
