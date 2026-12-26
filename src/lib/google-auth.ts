import { google } from 'googleapis';
import type { Env } from './deployment-config';

/** Service account auth for the Google APIs, limited to `scopes` */
export function googleAuth(scopes: string[], env: Env = process.env): InstanceType<typeof google.auth.GoogleAuth> {
  if (!env.GOOGLE_SERVICE_ACCOUNT_EMAIL || !env.GOOGLE_PRIVATE_KEY) {
    throw new Error('Google service account credentials not configured');
  }

  return new google.auth.GoogleAuth({
    credentials: {
      client_email: env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
      // Env vars often hold the key's line breaks as a literal \n
      private_key: env.GOOGLE_PRIVATE_KEY.replace(/\\n/g, '\n'),
    },
    scopes,
  });
}
