/**
 * Parcours de bout en bout sur les données de démonstration (npm run seed:demo, puis npm run dev) :
 *   node e2e/parcours.js
 * Une salariée pose un congé, son manager le valide, elle déclare un arrêt avec certificat,
 * et on vérifie que le manager ne peut pas ouvrir le certificat alors que la RH le peut.
 * Puis une note de frais : dépôt, validation par le manager, remboursement par la Finance.
 */
const { chromium } = require("playwright");
const { writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");

const BASE = process.env.APP_URL ?? "http://localhost:3000";
const check = (ok, label) => {
  console.log(`${ok ? "✓" : "✗"} ${label}`);
  if (!ok) process.exitCode = 1;
};

async function login(browser, who) {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  await page.goto(`${BASE}/login`);
  await page.getByRole("button", { name: new RegExp(who) }).click();
  await page.waitForURL(`${BASE}/`);
  return page;
}

async function pose(page, { type, first, last, file, months = 2 }) {
  await page.getByRole("button", { name: /Poser une absence/ }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: type }).click();
  for (let i = 0; i < months; i++) await dialog.getByRole("button", { name: "Mois suivant" }).click();
  await dialog.locator("button.day", { hasText: new RegExp(`^${first}$`) }).click();
  if (last) await dialog.locator("button.day", { hasText: new RegExp(`^${last}$`) }).click();
  if (file) await dialog.locator('input[type="file"]').setInputFiles(file);
  await page.waitForTimeout(700);
  const counted = await dialog.locator(".display.rise").innerText();
  await dialog.getByRole("button", { name: /Envoyer la demande|Enregistrer/ }).click();
  await dialog.waitFor({ state: "detached" });
  return counted;
}

(async () => {
  const browser = await chromium.launch();

  // 1. Léa pose une semaine de congé en février 2027 : le 1er février est férié, donc 4 jours.
  const lea = await login(browser, "Léa Fontaine");
  const counted = await pose(lea, { type: "Congés payés", first: 1, last: 5 });
  check(counted.trim() === "4", `semaine avec un jour férié : ${counted.trim()} jours décomptés (attendu 4)`);
  await lea.waitForTimeout(800);
  // Les demandes se lisent dans « Congés et absences », plus sur l'accueil.
  await lea.goto(`${BASE}/conges`);
  check(await lea.getByText("Du 1er février au 5 février 2027").first().isVisible(), "la demande apparaît dans « À venir », en attente");

  // 2. Son manager la voit et l'approuve.
  const yash = await login(browser, "Yash Ramdin");
  await yash.goto(`${BASE}/validations`);
  const card = yash.locator("article", { hasText: "Du 1er février au 5 février 2027" });
  check(await card.isVisible(), "le manager voit la demande à valider");
  await card.getByRole("button", { name: /Approuver/ }).click();
  await yash.waitForTimeout(1500);
  await lea.reload();
  check(await lea.locator("li", { hasText: "Du 1er février au 5 février 2027" }).getByText("Validé").isVisible(), "côté salariée, la demande passe à « Validé »");

  // 3. Arrêt maladie avec certificat : simple déclaration, sans validation.
  const pdf = join(tmpdir(), "certificat-test.pdf");
  writeFileSync(pdf, "%PDF-1.4\n% certificat de test\n");
  await pose(lea, { type: "Arrêt maladie", first: 9, last: 10, file: pdf });
  await lea.waitForTimeout(800);
  await lea.goto(`${BASE}/profil`);
  const link = await lea.getByRole("link", { name: "Ouvrir" }).first().getAttribute("href");
  check(Boolean(link), "le certificat est rangé dans « Mon profil › Mes justificatifs »");

  // 4. Confidentialité : le manager ne peut pas ouvrir le certificat, la RH oui, un visiteur non connecté non plus.
  const asManager = await yash.request.get(`${BASE}${link}`);
  check(asManager.status() === 404, `le manager ne peut pas ouvrir le certificat (réponse ${asManager.status()})`);
  const hr = await login(browser, "Anaëlle Poudret");
  const asHr = await hr.request.get(`${BASE}${link}`);
  check(asHr.status() === 200 && (await asHr.text()).startsWith("%PDF"), "la RH peut l'ouvrir, et le fichier est bien déchiffré");
  const anonymous = await (await browser.newContext()).request.get(`${BASE}${link}`);
  check(anonymous.status() === 401, `sans connexion, l'accès est refusé (réponse ${anonymous.status()})`);

  // 5. Cloisonnement des pages : une salariée n'entre ni dans la vue RH ni dans les réglages ni dans l'export.
  await lea.goto(`${BASE}/rh`);
  check(new URL(lea.url()).pathname === "/", "une salariée est renvoyée hors de la vue RH");
  await lea.goto(`${BASE}/parametres`);
  check(new URL(lea.url()).pathname === "/", "une salariée est renvoyée hors des réglages");
  check((await lea.request.get(`${BASE}/rh/export`)).status() === 403, "l'export Excel lui est refusé");
  const xlsx = await hr.request.get(`${BASE}/rh/export`);
  check(xlsx.status() === 200 && (await xlsx.body()).length > 3000, "la RH télécharge l'export Excel");

  // 5 bis. Seule la RH ouvre la fiche ou l'espace d'un salarié.
  await hr.goto(`${BASE}/rh?vue=salaries`);
  const fiche = await hr.getByRole("link", { name: /Nitish Beeharry/ }).first().getAttribute("href");
  await lea.goto(`${BASE}${fiche}`);
  check(new URL(lea.url()).pathname === "/", "une salariée ne peut pas ouvrir la fiche d'un collègue");
  await lea.goto(`${BASE}${fiche}/espace`);
  check(new URL(lea.url()).pathname === "/", "ni voir son espace");
  await hr.goto(`${BASE}${fiche}/espace`);
  check(await hr.getByText(/Tu vois l'espace de Nitish Beeharry/).isVisible(), "la RH voit l'espace du salarié tel qu'il le voit");
  check((await hr.getByRole("button", { name: /Poser une absence/ }).count()) === 0, "sans pouvoir agir à sa place depuis cet écran");

  // 6. Aucun e-mail n'est parti : tout est seulement enregistré.
  await hr.goto(`${BASE}/rh?vue=messages`);
  check(await hr.getByText("Aucun message ne part.").isVisible(), "mode essai : les messages sont enregistrés, pas envoyés");
  check((await hr.getByText("Envoyé", { exact: true }).count()) === 0, "aucun message marqué « Envoyé »");

  // 7. Note de frais : Léa la dépose, son manager la valide, la Finance la rembourse.
  const ticket = join(tmpdir(), "ticket-test.pdf");
  writeFileSync(ticket, "%PDF-1.4\n% ticket de test\n");
  await lea.goto(`${BASE}/frais`);
  await lea.getByRole("button", { name: /Nouvelle note de frais/ }).click();
  const form = lea.getByRole("dialog");
  await form.getByLabel("Montant payé").fill("1250,50");
  await form.getByLabel("Catégorie").selectOption("Transport");
  await form.getByLabel("C'était pour quoi ?").fill("Taxi test de parcours");
  await form.locator('input[type="file"]').setInputFiles(ticket);
  await form.getByRole("button", { name: "Envoyer la note" }).click();
  await form.waitFor({ state: "detached" });
  await lea.waitForTimeout(800);
  const note = lea.locator("li", { hasText: "Taxi test de parcours" });
  check(await note.getByText("En attente", { exact: true }).isVisible(), "la note de frais est déposée, en attente chez le manager");
  const receipt = await note.getByRole("link", { name: /Justificatif/ }).getAttribute("href");

  await yash.goto(`${BASE}/validations`);
  const expenseCard = yash.locator("article", { hasText: "Taxi test de parcours" });
  check(await expenseCard.getByText(/1.250,50/).isVisible(), "le manager voit la note de frais et son montant");
  const asBoss = await yash.request.get(`${BASE}${receipt}`);
  check(asBoss.status() === 200 && (await asBoss.text()).startsWith("%PDF"), "le manager peut ouvrir le justificatif");
  check((await hr.request.get(`${BASE}${receipt}`)).status() === 404, "la RH ne peut pas ouvrir le justificatif d'une note de frais");
  const nitish = await login(browser, "Nitish Beeharry");
  check((await nitish.request.get(`${BASE}${receipt}`)).status() === 404, "un collègue non plus");
  check((await nitish.request.get(`${BASE}/frais/export`)).status() === 403, "l'export des notes de frais est refusé à un salarié");
  await nitish.goto(`${BASE}/frais?vue=finance`);
  check((await nitish.getByText("Taxi test de parcours").count()) === 0, "un salarié ne voit pas les notes des autres");
  await expenseCard.getByRole("button", { name: /Approuver/ }).click();
  await yash.waitForTimeout(1500);

  const cfo = await login(browser, "Nathalie Rivière");
  await cfo.goto(`${BASE}/frais?vue=finance`);
  const toPay = cfo.locator("li", { hasText: "Taxi test de parcours" });
  check(await toPay.isVisible(), "la Finance voit la note validée, à rembourser");
  check((await cfo.request.get(`${BASE}${receipt}`)).status() === 200, "elle peut télécharger le justificatif");
  const sheet = await cfo.request.get(`${BASE}/frais/export`);
  check(sheet.status() === 200 && (await sheet.body()).length > 3000, "et l'export Excel des notes de frais");
  await toPay.getByRole("button", { name: "Marquer remboursé" }).click();
  await cfo.waitForTimeout(1500);
  await lea.reload();
  check(await lea.locator("li", { hasText: "Taxi test de parcours" }).getByText("Remboursée", { exact: true }).isVisible(), "côté salariée, la note passe à « Remboursée »");

  await browser.close();
  console.log(process.exitCode ? "\nDes vérifications ont échoué." : "\nTout est bon.");
})();
