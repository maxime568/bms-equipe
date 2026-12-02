// Lancé par la tâche planifiée de l'hébergeur : réveille l'outil pour ses travaux de fond.
const url = `${(process.env.APP_URL ?? "").replace(/\/$/, "")}/api/cron`;
const response = await fetch(url, { method: "POST", headers: { authorization: `Bearer ${process.env.CRON_SECRET ?? ""}` } });
console.log(response.status, await response.text());
if (!response.ok) process.exit(1);
