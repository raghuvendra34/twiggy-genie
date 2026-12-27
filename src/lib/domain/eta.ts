const EARTH_RADIUS_KM = 6371;
const AVG_CITY_SPEED_KM_PER_HOUR = 15;
const PICKUP_BUFFER_MINUTES = 2;

export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(EARTH_RADIUS_KM * c * 100) / 100;
}

export function estimateTravelMinutes(distanceKm: number): number {
  if (distanceKm <= 0) return PICKUP_BUFFER_MINUTES;
  const rideMinutes = (distanceKm / AVG_CITY_SPEED_KM_PER_HOUR) * 60;
  // Cap outlier distances across demo coordinates while remaining monotonic
  return Math.max(5, Math.min(45, Math.ceil(rideMinutes) + PICKUP_BUFFER_MINUTES));
}

export function calculateDeliveryEta(
  prepMinutes: number,
  restaurantLat: number,
  restaurantLng: number,
  userLat: number,
  userLng: number,
): { distanceKm: number; travelMinutes: number; etaMinutes: number } {
  const distanceKm = haversineDistanceKm(restaurantLat, restaurantLng, userLat, userLng);
  const travelMinutes = estimateTravelMinutes(distanceKm);
  return {
    distanceKm,
    travelMinutes,
    etaMinutes: prepMinutes + travelMinutes,
  };
}

/**
 * Checks whether a given "HH:MM-HH:MM" window includes the supplied minute-of-day.
 * Properly supports overnight windows such as "18:00-02:00".
 */
export function isWithinOpenHours(openHours: string, now = new Date()): boolean {
  const match = /^(\d{1,2}):(\d{2})-(\d{1,2}):(\d{2})$/.exec(openHours.trim());
  if (!match) return true;
  const start = Number(match[1]) * 60 + Number(match[2]);
  const end = Number(match[3]) * 60 + Number(match[4]);
  const current = now.getHours() * 60 + now.getMinutes();

  if (start === end) return true;
  if (start < end) {
    return current >= start && current < end;
  }
  // Overnight wraparound (e.g., 18:00-02:00)
  return current >= start || current < end;
}
