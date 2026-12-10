export const paceMeetRadiusKm = 25;
export const paceMeetSparseCount = 3;

// Great-circle distance between two city centres in kilometres.
export const paceMeetDistanceSql = `6371 * 2 * asin(least(1, sqrt(
  power(sin(radians(c.latitude-o.latitude)/2),2)
  + cos(radians(o.latitude))*cos(radians(c.latitude))
  * power(sin(radians(c.longitude-o.longitude)/2),2)
)))`;
