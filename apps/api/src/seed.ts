import { VehicleType, type DriverProfile, type RiderProfile } from '@my-ride/shared';
import { getStore } from './store/index.js';

/**
 * Demo profiles so a fresh `memory` boot has something to render. Ids are stable
 * and match the ones the web app's dev login uses.
 */

export const DEMO_RIDER: RiderProfile = {
  id: 'rider_demo',
  name: 'Aarav Sharma',
  phone: '+91 98765 43210',
  rating: 4.9,
};

export const DEMO_DRIVERS: DriverProfile[] = [
  {
    id: 'driver_demo',
    name: 'Ravi Kumar',
    phone: '+91 90000 11111',
    vehicleType: VehicleType.BIKE,
    vehicleNumber: 'TS 09 EA 4521',
    vehicleModel: 'Honda Activa',
    rating: 4.8,
    totalRides: 1284,
  },
  {
    id: 'driver_bot_1',
    name: 'Suresh Reddy',
    phone: '+91 90000 22222',
    vehicleType: VehicleType.BIKE,
    vehicleNumber: 'TS 09 FB 7788',
    vehicleModel: 'TVS Jupiter',
    rating: 4.7,
    totalRides: 903,
  },
  {
    id: 'driver_bot_2',
    name: 'Imran Khan',
    phone: '+91 90000 33333',
    vehicleType: VehicleType.AUTO,
    vehicleNumber: 'TS 09 UB 1234',
    vehicleModel: 'Bajaj RE',
    rating: 4.6,
    totalRides: 2140,
  },
  {
    id: 'driver_bot_3',
    name: 'Vikram Singh',
    phone: '+91 90000 44444',
    vehicleType: VehicleType.CAB,
    vehicleNumber: 'TS 09 TC 9090',
    vehicleModel: 'Maruti Dzire',
    rating: 4.9,
    totalRides: 3567,
  },
];

export async function seed(): Promise<void> {
  const store = getStore();
  await store.upsertRider(DEMO_RIDER);
  await Promise.all(DEMO_DRIVERS.map((d) => store.upsertDriver(d)));
}
