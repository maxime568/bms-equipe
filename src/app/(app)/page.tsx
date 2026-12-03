import { Space } from "@/components/Space";
import { requireUser } from "@/lib/auth";

/** Accueil : toujours sur l'année en cours (le choix de l'année se fait dans « Congés et absences »). */
export default async function HomePage() {
  const user = await requireUser();
  return <Space user={user} viewer={user} basePath="/" part="accueil" />;
}
