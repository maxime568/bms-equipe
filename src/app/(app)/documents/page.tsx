import { redirect } from "next/navigation";

/** Les documents sont rangés dans « Mon profil ». */
export default function DocumentsPage() {
  redirect("/profil");
}
