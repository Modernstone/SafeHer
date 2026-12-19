export interface SosDispatchContact {
  name: string;
  phone: string;
  email: string;
}

export interface SosDispatchInput {
  eventId: string;
  uid?: string;
  userName: string;
  lat: number;
  lng: number;
  addressLabel: string;
  note: string;
  contacts: SosDispatchContact[];
}

export interface SosDispatchReceipt {
  contactEmail: string;
  contactName: string;
  channel: 'in_app' | 'sms_relay';
  deliveryStatus: 'sent' | 'retry_pending';
  statusDetail: string;
}

export interface SosDispatchResult {
  eventId: string;
  dispatchedAt: string;
  dispatchedVia: 'firebase_backend' | 'firebase_and_webhook';
  externalWebhookConfigured: boolean;
  policeServicesContacted: false;
  emergencyDisclaimer: string;
  statusMessage: string;
  receipts: SosDispatchReceipt[];
}

export function isSafeWebhookUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '[::1]' ||
      host === '169.254.169.254' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function resolveWebhookConfig(rawEnvUrl?: string): {
  configured: boolean;
  valid: boolean;
  url?: string;
} {
  const trimmed = rawEnvUrl?.trim() ?? '';
  if (!trimmed) {
    return { configured: false, valid: false };
  }
  if (!isSafeWebhookUrl(trimmed)) {
    return { configured: true, valid: false };
  }
  return { configured: true, valid: true, url: trimmed };
}

export async function dispatchSosAlert(
  input: SosDispatchInput,
  options?: {
    webhookUrl?: string;
    fetchImpl?: typeof fetch;
  }
): Promise<SosDispatchResult> {
  const config = resolveWebhookConfig(options?.webhookUrl);
  const fetchFn = options?.fetchImpl ?? fetch;

  let webhookDelivered = false;
  let statusMessage =
    'Alert recorded in Firebase Firestore and delivered in-app to authorized trusted contacts. External SMS/WhatsApp webhook (SOS_WEBHOOK_URL) is not configured.';

  if (config.configured && !config.valid) {
    statusMessage =
      'Configured SOS_WEBHOOK_URL is invalid or uses an unsafe/non-HTTPS host; alert delivered via in-app Firebase channel only.';
  } else if (config.valid && config.url) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const relayResp = await fetchFn(config.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          type: 'AASHRAYA_SOS',
          eventId: input.eventId,
          uid: input.uid,
          userName: input.userName,
          coordinates: { lat: input.lat, lng: input.lng },
          addressLabel: input.addressLabel,
          note: input.note,
          contacts: input.contacts,
          timestamp: new Date().toISOString(),
        }),
      });
      clearTimeout(timeout);
      if (relayResp.ok) {
        webhookDelivered = true;
        statusMessage = 'Alert delivered via Firebase in-app channel and external SMS/webhook relay.';
      } else {
        statusMessage = `External webhook returned HTTP ${relayResp.status}; saved in Firebase and queued for external retry.`;
      }
    } catch {
      statusMessage =
        'External webhook unreachable; saved in Firebase in-app alert feed and marked retry_pending for external relay.';
    }
  }

  const useRelayStatus = config.valid;
  const receipts: SosDispatchReceipt[] = input.contacts.map((contact) => ({
    contactEmail: contact.email,
    contactName: contact.name,
    channel: useRelayStatus ? 'sms_relay' : 'in_app',
    deliveryStatus: useRelayStatus ? (webhookDelivered ? 'sent' : 'retry_pending') : 'sent',
    statusDetail: statusMessage,
  }));

  return {
    eventId: input.eventId,
    dispatchedAt: new Date().toISOString(),
    dispatchedVia: webhookDelivered ? 'firebase_and_webhook' : 'firebase_backend',
    externalWebhookConfigured: config.valid,
    policeServicesContacted: false,
    emergencyDisclaimer:
      'Automated platform alerts notify your saved trusted contacts via Firebase (and optional external webhook when configured). Police (112) and Women Helpline (1091) are not automatically contacted—use the direct call buttons immediately.',
    statusMessage,
    receipts,
  };
}
