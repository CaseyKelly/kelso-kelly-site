/** Longest value /api/contact accepts per field, in characters. The form enforces the same limits. */
export const CONTACT_MAX_LENGTHS = {
  name: 100,
  email: 254,
  eventType: 100,
  date: 50,
  message: 5000,
} as const;
