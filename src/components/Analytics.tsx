'use client';

import { useEffect } from 'react';
import { startAnalytics } from '@/lib/analytics';

/** Starts analytics once the page has loaded. */
export function Analytics(): null {
  useEffect(startAnalytics, []);
  return null;
}
