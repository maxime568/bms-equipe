-- Réparation : l'enregistrement d'une fiche salarié désactivait le compte par erreur.
-- On réactive les comptes dont la fiche a été enregistrée (trace dans le journal) et qui n'ont pas quitté l'entreprise.
UPDATE "User" u SET "active" = true
WHERE u."active" = false
  AND (u."endDate" IS NULL OR u."endDate" >= CURRENT_DATE)
  AND EXISTS (SELECT 1 FROM "AuditLog" a WHERE a."action" = 'Fiche salarié modifiée' AND a."detail" = u."email");
