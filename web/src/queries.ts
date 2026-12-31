import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { all, request } from "./api";
import { useApp } from "./app-context";
import { datedEntries } from "./odometer";
import type {
  DashboardItem,
  DashboardResponse,
  History,
  Motorcycle,
  Schedule,
  UserProfile,
} from "./types";

export const useBikes = () =>
  useQuery({
    queryKey: ["bikes"],
    queryFn: () => all<Motorcycle>("/motorcycles"),
  });
/** Every tracked task of every bike, with its status. */
export const useItems = () =>
  useQuery({
    queryKey: ["dashboard"],
    queryFn: () => request<DashboardResponse>("/dashboard"),
    select: (d): DashboardItem[] => [...d.overdue, ...d.dueSoon, ...d.upcoming],
  });
export const useSchedules = (bikeId: string) =>
  useQuery({
    queryKey: ["schedules", bikeId],
    queryFn: () => all<Schedule>("/motorcycles/" + bikeId + "/schedules"),
    enabled: !!bikeId,
  });
export const useProfile = () =>
  useQuery({
    queryKey: ["profile"],
    queryFn: () => request<UserProfile>("/users/me"),
  });
const history = {
  queryKey: ["history"],
  queryFn: () => request<History>("/history"),
};
export const useHistory = () => useQuery(history);
/** A bike's entries with an odometer value, latest first. */
export const useDated = (bikeId: string) =>
  useQuery({
    ...history,
    select: (h) => datedEntries(h, bikeId),
  });
/** Names bikes, also removed ones. */
export function useBikeName() {
  const { bikes } = useApp(),
    { data } = useHistory();
  return (id: string) => {
    const removed = data?.removedBikes.find((b) => b.id === id);
    return (
      bikes.find((b) => b.id === id)?.name ??
      (removed ? removed.name + " (removed)" : "Removed bike")
    );
  };
}
/** Removes a task or a bike after asking. */
export function useRemove(path: string, removed: string, then: () => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => request(path, "DELETE"),
    onSuccess: async () => {
      toast.success(removed);
      then();
      await qc.invalidateQueries();
    },
  });
}
