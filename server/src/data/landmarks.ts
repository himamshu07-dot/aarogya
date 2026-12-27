export interface Landmark {
  id: string;
  name: string;
  area: string;
  lat: number;
  lng: number;
}

export const BENGALURU_LANDMARKS: Landmark[] = [
  { id: 'lm-koramangala', name: 'Sony World Signal, Koramangala', area: 'Koramangala', lat: 12.9352, lng: 77.6245 },
  { id: 'lm-indiranagar', name: '100 Feet Road Metro, Indiranagar', area: 'Indiranagar', lat: 12.9784, lng: 77.6408 },
  { id: 'lm-jayanagar', name: 'Jayanagar 4th Block Complex', area: 'Jayanagar', lat: 12.9279, lng: 77.5831 },
  { id: 'lm-mgroad', name: 'MG Road Metro Station', area: 'Central Bengaluru', lat: 12.9756, lng: 77.6066 },
  { id: 'lm-silkboard', name: 'Central Silk Board Junction', area: 'BTM / HSR', lat: 12.9177, lng: 77.6238 },
  { id: 'lm-bellandur', name: 'Ecospace / Bellandur Gate, ORR', area: 'Bellandur', lat: 12.9279, lng: 77.6762 },
  { id: 'lm-bannerghatta', name: 'IIM Bangalore, Bannerghatta Rd', area: 'Bannerghatta Road', lat: 12.8958, lng: 77.6022 },
  { id: 'lm-marathahalli', name: 'Marathahalli Bridge Junction', area: 'Marathahalli', lat: 12.9569, lng: 77.7011 },
  { id: 'lm-majestic', name: 'Kempegowda Bus Station (Majestic)', area: 'Majestic', lat: 12.9778, lng: 77.5713 },
  { id: 'lm-hebbal', name: 'Hebbal Flyover Junction', area: 'Hebbal', lat: 13.0358, lng: 77.5970 },
];
