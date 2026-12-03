import { Space } from "@/components/Space";
import { requireUser } from "@/lib/auth";

/** Mes congés et absences : compteurs, agenda de l'année et demandes. */
export default async function LeavePage({ searchParams }: { searchParams: Promise<{ annee?: string }> }) {
  const user = await requireUser();
  return <Space user={user} viewer={user} annee={(await searchParams).annee} basePath="/conges" />;
}
