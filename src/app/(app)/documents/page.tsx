import Link from "next/link";
import { DocumentList } from "@/components/DocumentList";
import { PageHeader } from "@/components/ui";
import { isHR, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";

export default async function DocumentsPage() {
  const user = await requireUser();
  const documents = await db.document.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, select: { id: true, kind: true, title: true, filename: true, size: true, createdAt: true } });
  const contracts = documents.filter((d) => d.kind !== "JUSTIFICATIF");
  const proofs = documents.filter((d) => d.kind === "JUSTIFICATIF");
  return (
    <>
      <PageHeader title="Mes documents" subtitle="Ton contrat et tes avenants, déposés par la RH. Toi seul·e et la RH pouvez les ouvrir." />
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card rise p-5 md:p-6" style={{ "--i": 1 } as React.CSSProperties}>
          <h2 className="h2 mb-1">Contrat et avenants</h2>
          <DocumentList documents={contracts} />
        </section>
        <section className="card rise p-5 md:p-6" style={{ "--i": 2 } as React.CSSProperties}>
          <h2 className="h2 mb-1">Mes justificatifs</h2>
          <p className="text-[13px] text-muted">Certificats joints à tes absences. Ton manager ne les voit pas.</p>
          <DocumentList documents={proofs} />
        </section>
      </div>
      {isHR(user) && (
        <p className="rise mt-6 text-sm text-muted" style={{ "--i": 3 } as React.CSSProperties}>
          Pour déposer le contrat d'un salarié, ouvre sa fiche depuis{" "}
          <Link href="/rh?vue=salaries" className="link">
            Vue RH › Salariés
          </Link>
          .
        </p>
      )}
    </>
  );
}
