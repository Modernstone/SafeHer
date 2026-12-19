import test from 'node:test';
import assert from 'node:assert/strict';
import { dispatchSosAlert, isSafeWebhookUrl, resolveWebhookConfig } from './sosDispatch.ts';

test('isSafeWebhookUrl blocks non-HTTPS, localhost, and private/metadata IPs', () => {
  assert.equal(isSafeWebhookUrl('http://example.com/hook'), false);
  assert.equal(isSafeWebhookUrl('https://localhost:3000/hook'), false);
  assert.equal(isSafeWebhookUrl('https://127.0.0.1/hook'), false);
  assert.equal(isSafeWebhookUrl('https://169.254.169.254/latest'), false);
  assert.equal(isSafeWebhookUrl('https://10.0.0.5/hook'), false);
  assert.equal(isSafeWebhookUrl('https://192.168.1.1/hook'), false);
  assert.equal(isSafeWebhookUrl('https://172.16.0.5/hook'), false);
  assert.equal(isSafeWebhookUrl('https://hooks.example.org/aashraya-sos'), true);
});

test('dispatchSosAlert works without SOS_WEBHOOK_URL via honest in-app Firebase receipts', async () => {
  let fetchCalled = false;
  const result = await dispatchSosAlert(
    {
      eventId: 'sos-test-1',
      uid: 'user-123',
      userName: 'Meera',
      lat: 12.9716,
      lng: 77.5946,
      addressLabel: 'Bengaluru (12.9716, 77.5946)',
      note: 'Need check-in',
      contacts: [
        { name: 'Ananya', phone: '+919876543210', email: 'ananya@example.com' },
      ],
    },
    {
      webhookUrl: '',
      fetchImpl: async () => {
        fetchCalled = true;
        return new Response('ok');
      },
    }
  );

  assert.equal(fetchCalled, false);
  assert.equal(result.externalWebhookConfigured, false);
  assert.equal(result.dispatchedVia, 'firebase_backend');
  assert.equal(result.policeServicesContacted, false);
  assert.equal(result.receipts.length, 1);
  assert.equal(result.receipts[0].channel, 'in_app');
  assert.equal(result.receipts[0].deliveryStatus, 'sent');
});

test('dispatchSosAlert invokes valid HTTPS webhook and marks retry_pending on failure', async () => {
  const okResult = await dispatchSosAlert(
    {
      eventId: 'sos-test-2',
      userName: 'Meera',
      lat: 12.97,
      lng: 77.59,
      addressLabel: 'Bengaluru',
      note: '',
      contacts: [{ name: 'Ananya', phone: '+919876543210', email: 'ananya@example.com' }],
    },
    {
      webhookUrl: 'https://relay.example.org/sos',
      fetchImpl: async () => new Response('accepted', { status: 202 }),
    }
  );
  assert.equal(okResult.externalWebhookConfigured, true);
  assert.equal(okResult.dispatchedVia, 'firebase_and_webhook');
  assert.equal(okResult.receipts[0].channel, 'sms_relay');
  assert.equal(okResult.receipts[0].deliveryStatus, 'sent');

  const failResult = await dispatchSosAlert(
    {
      eventId: 'sos-test-3',
      userName: 'Meera',
      lat: 12.97,
      lng: 77.59,
      addressLabel: 'Bengaluru',
      note: '',
      contacts: [{ name: 'Ananya', phone: '+919876543210', email: 'ananya@example.com' }],
    },
    {
      webhookUrl: 'https://relay.example.org/sos',
      fetchImpl: async () => new Response('down', { status: 503 }),
    }
  );
  assert.equal(failResult.externalWebhookConfigured, true);
  assert.equal(failResult.dispatchedVia, 'firebase_backend');
  assert.equal(failResult.receipts[0].channel, 'sms_relay');
  assert.equal(failResult.receipts[0].deliveryStatus, 'retry_pending');
});

test('resolveWebhookConfig treats blank env string as unconfigured', () => {
  assert.deepEqual(resolveWebhookConfig('   '), { configured: false, valid: false });
});
