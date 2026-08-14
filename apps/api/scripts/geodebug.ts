import { encodeGeohash, coveringPrefixes, precisionForRadius, haversineM } from '@my-ride/shared';

const PICKUP = { lat: 17.4483, lng: 78.3915 };
const NEAR = { lat: 17.4525, lng: 78.3948 };
const FARTHER = { lat: 17.4605, lng: 78.4005 };

console.log('precision for 3000m:', precisionForRadius(3000));
console.log('driver NEAR geohash(7):', encodeGeohash(NEAR.lat, NEAR.lng));
console.log('driver FARTHER geohash(7):', encodeGeohash(FARTHER.lat, FARTHER.lng));
console.log('prefixes for pickup r=3000:', coveringPrefixes(PICKUP, 3000));
console.log('distance NEAR m:', Math.round(haversineM(PICKUP, NEAR)));
console.log('distance FARTHER m:', Math.round(haversineM(PICKUP, FARTHER)));
