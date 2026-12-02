import Link from "next/link";
import { notFound } from "next/navigation";
import { Space } from "@/components/Space";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { audit } from "@/lib/email";

/** La RH ou un administrateur regarde l'espace d'un salarié tel qu'il le voit. Chaque consultation est notée au journal. */
export default async function EmployeeSpacePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ annee?: string }> }) {
  const viewer = await requireUser(["ADMIN", "RH"]);
  const { id } = await params;
  const person = await db.user.findUnique({ where: { id } });
  if (!person) notFound();
  if (person.id !== viewer.id) await audit(viewer.email, "Espace salarié consulté", person.email);
  return (
    <>
      <Link href={`/rh/salaries/${id}`} className="link rise mb-4 inline-block text-sm">
        ‹ Retour à la fiche de {person.name}
      </Link>
      <Space user={person} viewer={viewer} annee={(await searchParams).annee} basePath={`/rh/salaries/${id}/espace`} />
    </>
  );
}
