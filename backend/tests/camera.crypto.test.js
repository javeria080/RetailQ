/**
 * RETAILQ - Camera Credential Encryption & URL Redaction Tests
 */
const { encryptSecret, decryptSecret, redactStreamUrl, sanitizeCamera } = require('../src/modules/videos/camera.crypto');

describe('camera.crypto', () => {
  it('encrypts and decrypts secrets round-trip without exposing plaintext', () => {
    const encrypted = encryptSecret('SuperSecret!42');
    expect(encrypted).toBeTruthy();
    expect(encrypted).not.toContain('SuperSecret');
    expect(encrypted.startsWith('v1:')).toBe(true);
    expect(decryptSecret(encrypted)).toBe('SuperSecret!42');
  });

  it('returns null for blank or malformed secrets', () => {
    expect(encryptSecret('')).toBeNull();
    expect(encryptSecret(null)).toBeNull();
    expect(decryptSecret('not-encrypted')).toBeNull();
  });

  it('redacts embedded credentials from RTSP/HTTP URLs', () => {
    expect(redactStreamUrl('rtsp://admin:pass123@192.168.1.50:554/stream1')).toBe(
      'rtsp://***:***@192.168.1.50:554/stream1'
    );
    expect(redactStreamUrl('0')).toBe('0');
  });

  it('sanitizes camera rows so encrypted passwords are never returned', () => {
    const row = {
      id: 'cam-1',
      name: 'Entrance Cam',
      streamUrl: 'rtsp://admin:pass@10.0.0.5:554/live',
      passwordEncrypted: encryptSecret('pass'),
    };
    const safe = sanitizeCamera(row);
    expect(safe.passwordEncrypted).toBeUndefined();
    expect(safe.hasPassword).toBe(true);
    expect(safe.streamUrl).toBe('rtsp://***:***@10.0.0.5:554/live');
  });
});
