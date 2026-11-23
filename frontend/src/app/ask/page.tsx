import AdvisorPage from "@/components/advisor/AdvisorPage";
import RequireAuth from "@/components/auth/RequireAuth";

// Ask Lumen on its own: the installable app opens here (see app/manifest.ts).
export default function Ask() {
  return (
    <RequireAuth>
      <AdvisorPage app />
    </RequireAuth>
  );
}
