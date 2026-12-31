import { useQuery } from "@tanstack/react-query";
import { all, request } from "./api";
import { datedEntries } from "./odometer";
import type { OdometerReading, ServiceLog } from "./types";

/** A bike's readings and services, latest first. */
export function useDated(bikeId: string) {
  return useQuery({
    queryKey: ["dated", bikeId],
    queryFn: async () => {
      const [readings, logs] = await Promise.all([
        request<OdometerReading[]>("/motorcycles/" + bikeId + "/readings"),
        all<ServiceLog>("/service-logs?motorcycleId=" + bikeId),
      ]);
      return datedEntries(readings, logs);
    },
    enabled: !!bikeId,
  });
}
