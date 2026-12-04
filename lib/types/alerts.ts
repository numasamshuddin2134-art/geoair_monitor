/**
 * Email and browser push alert subscription types
 */

export type AlertLocationSource = "selected" | "current_gps" | "custom_search";

export interface AlertSubscription {
  id: string;
  email: string;
  locationName: string;
  latitude: number;
  longitude: number;
  locationSource: AlertLocationSource;
  aqiThreshold: number;
  emailEnabled: boolean;
  pushEnabled: boolean;
  notifyOnFires: boolean;
  createdAt: string;
  lastNotifiedAt?: string;
  lastNotifiedAqi?: number;
}

export interface AlertDispatchResult {
  subscriptionId?: string;
  email: string;
  locationName: string;
  sent: boolean;
  triggered: boolean;
  reason?: string;
  messageId?: string;
  evaluatedAqi: number;
  fireCount: number;
  error?: string;
}
