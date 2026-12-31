import {
  APP_CONFIG,
  calculateDashboardKPIs,
  deriveMemberStatus,
  getTodayInTimezone,
  type MembershipCycle,
  type MemberWithStatus,
} from "@gymkhata/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { cacheReadSnapshot, readCachedSnapshot } from "@/lib/query-client";
import {
  fetchGymWorkspace,
  fetchMemberHistoryDetails,
  type GymWorkspacePayload,
} from "./api";
import { useAuth } from "./auth-context";

export function useGymWorkspace() {
  const { gymContext } = useAuth();
  const gym = gymContext?.gym ?? null;
  const gymId = gym?.id ?? null;

  const query = useQuery({
    queryKey: ["gym-workspace", gymId],
    enabled: Boolean(gymId),
    placeholderData: () =>
      gymId
        ? readCachedSnapshot<GymWorkspacePayload>(`workspace:${gymId}`)
        : undefined,
    queryFn: async () => {
      if (!gymId) throw new Error("No gym selected");
      const payload = await fetchGymWorkspace(gymId);
      cacheReadSnapshot(`workspace:${gymId}`, payload);
      return payload;
    },
  });

  const today = useMemo(
    () => getTodayInTimezone(gym?.timezone ?? APP_CONFIG.defaultTimezone),
    [gym?.timezone]
  );

  const membersWithStatus: MemberWithStatus[] = useMemo(() => {
    if (!query.data || !gym) return [];
    const cyclesByMember = new Map<string, MembershipCycle[]>();
    for (const c of query.data.cycles) {
      const arr = cyclesByMember.get(c.member_id) ?? [];
      arr.push(c);
      cyclesByMember.set(c.member_id, arr);
    }

    const expiringWindow =
      gym.reminder_settings_json?.expiring_soon_days ??
      APP_CONFIG.expiringSoonWindowDays;

    return query.data.members.map((member) => {
      const memberCycles = cyclesByMember.get(member.id) ?? [];
      const status = deriveMemberStatus(
        member,
        memberCycles,
        today,
        gym.default_fee,
        expiringWindow
      );
      return { member, cycles: memberCycles, status };
    });
  }, [query.data, gym, today]);

  const kpis = useMemo(() => {
    if (!query.data) return null;
    return calculateDashboardKPIs(
      membersWithStatus,
      query.data.payments,
      today
    );
  }, [membersWithStatus, query.data, today]);

  return {
    ...query,
    gym,
    today,
    membersWithStatus,
    kpis,
    payments: query.data?.payments ?? [],
    plans: query.data?.plans ?? [],
    templates: query.data?.templates ?? [],
  };
}

export function useInvalidateWorkspace() {
  const queryClient = useQueryClient();
  const { gymContext, refreshGymContext } = useAuth();
  const gymId = gymContext?.gym?.id;

  return async () => {
    await Promise.all([
      gymId
        ? queryClient.invalidateQueries({ queryKey: ["gym-workspace", gymId] })
        : Promise.resolve(),
      queryClient.invalidateQueries({ queryKey: ["member-history"] }),
      refreshGymContext(),
    ]);
  };
}

export function useMemberHistory(memberId: string | undefined) {
  return useQuery({
    queryKey: ["member-history", memberId],
    enabled: Boolean(memberId),
    queryFn: () => fetchMemberHistoryDetails(memberId!),
  });
}
