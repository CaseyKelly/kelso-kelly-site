import { Resend } from 'resend';
import { reportError } from '@/lib/report-error';

const resend = new Resend(process.env.RESEND_API_KEY);

// Warn if alert email is not configured in production
if (process.env.NODE_ENV === 'production' && !process.env.ALERT_EMAIL) {
  console.warn('⚠️  ALERT_EMAIL environment variable is not configured - webhook alerts will not be sent');
}

export interface WebhookAlert {
  type:
    | 'renewal_failed'
    | 'duplicate_detected'
    | 'expired_found'
    | 'renewal_success'
    | 'removals_held'
    | 'sync_failed'
    | 'push_failed';
  message: string;
  details?: unknown;
}

/**
 * Send email alert about webhook issues, held removals or failing syncs
 * Only sends in production to avoid spam during development
 * Requires ALERT_EMAIL environment variable to be configured
 * Never throws. Returns false when the email didn't go out.
 */
export async function sendWebhookAlert(alert: WebhookAlert): Promise<boolean> {
  // Only send emails in production to avoid spam during development
  if (process.env.NODE_ENV !== 'production') {
    console.log('[DEV] Would send alert:', alert);
    return true;
  }

  // Check if alert email is configured
  const alertEmail = process.env.ALERT_EMAIL;
  if (!alertEmail) {
    console.warn('[Webhook Alert] ALERT_EMAIL not configured, skipping notification:', alert.type);
    return false;
  }

  try {
    const label =
      alert.type === 'removals_held' || alert.type === 'sync_failed' ? 'Content Sync Alert' : 'Webhook Alert';
    const subject = `🔔 ${label}: ${alert.type.replace(/_/g, ' ').toUpperCase()}`;

    const emailContent = `
${label}: ${alert.message}

Type: ${alert.type}
Timestamp: ${new Date().toISOString()}

${alert.details ? `Details:\n${JSON.stringify(alert.details, null, 2)}` : ''}

---
Kelso Kelly Music Website
https://kelso-kelly-site.vercel.app
    `.trim();

    // Resend returns API errors rather than throwing them
    const { error } = await resend.emails.send({
      from: process.env.RESEND_FROM_EMAIL || 'onboarding@resend.dev',
      to: alertEmail,
      subject,
      text: emailContent,
    });

    if (error) throw new Error(`${error.name}: ${error.message}`);

    console.log('Alert email sent:', alert.type);
    return true;
  } catch (error) {
    console.error('Failed to send webhook alert email:', error);
    // Don't throw - we don't want email failures to break the cron job
    reportError(error, { area: 'alert-email', tags: { alert: alert.type } });
    return false;
  }
}

/**
 * Send a success summary email after webhook operations
 * Only sends if there were actual changes or failures
 */
export async function sendWebhookSummary(summary: {
  renewed: number;
  failed: number;
  duplicatesCleaned: number;
}): Promise<void> {
  if (summary.renewed === 0 && summary.failed === 0 && summary.duplicatesCleaned === 0) {
    return; // Don't send email if nothing happened
  }

  const hasFailures = summary.failed > 0 || summary.duplicatesCleaned > 0;

  await sendWebhookAlert({
    type: hasFailures ? 'renewal_failed' : 'renewal_success',
    message: `Webhook renewal completed: ${summary.renewed} renewed, ${summary.failed} failed, ${summary.duplicatesCleaned} duplicates cleaned`,
    details: summary,
  });
}
