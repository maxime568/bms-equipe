import { Space } from "@/components/Space";
import { requireUser } from "@/lib/auth";

export default async function HomePage({ searchParams }: { searchParams: Promise<{ annee?: string }> }) {
  const user = await requireUser();
  return <Space user={user} viewer={user} annee={(await searchParams).annee} basePath="/" part="accueil" />;
}
