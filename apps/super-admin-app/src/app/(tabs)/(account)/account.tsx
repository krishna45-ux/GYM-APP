import { useQuery } from "@tanstack/react-query";
import { fetchAdminContext } from "@/features/admin-api";
import { AdminAccountScreen } from "@/screens/account-screen";

export default function AccountRoute() {
  const { data } = useQuery({
    queryKey: ["admin-context"],
    queryFn: fetchAdminContext,
  });
  return (
    <AdminAccountScreen
      email={data?.profile?.email}
      fullName={data?.profile?.full_name}
    />
  );
}
