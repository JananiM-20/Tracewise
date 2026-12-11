import { apiClient } from "./apiClient";

export interface HealthCheckResponse {
  status: string;
  service: string;
  version: string;
}

export const healthService = {
  checkHealth: async (): Promise<HealthCheckResponse> => {
    return apiClient<HealthCheckResponse>("/health");
  },
};
