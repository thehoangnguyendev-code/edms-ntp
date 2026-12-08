/**
 * Security Utilities
 * XSS protection, sanitization, validation, and encryption helpers
 */

// Optional import - install with: npm install dompurify @types/dompurify
let DOMPurify: any;
try {
  // Dynamic import not available synchronously; using fallback sanitizer
  // To enable DOMPurify: npm install dompurify @types/dompurify
  // Then: import DOMPurify from 'dompurify';
  DOMPurify = null;
} catch {
  // DOMPurify not available, fallback sanitizer will be used
}

/**
 * Simple encryption for sensitive data in localStorage
 * Uses base64 + XOR cipher (for basic obfuscation, not cryptographically secure)
 * For production, use Web Crypto API or backend encryption
 */
const ENCRYPTION_KEY = import.meta.env.VITE_ENCRYPTION_KEY || 'EQMS_SECRET_KEY_2026';

/**
 * Generate UUID with graceful fallback for environments that do not support crypto.randomUUID.
 */
export const safeRandomUUID = (): string => {
  const cryptoApi = globalThis.crypto;

  if (cryptoApi?.randomUUID) {
    return cryptoApi.randomUUID();
  }

  if (cryptoApi?.getRandomValues) {
    const bytes = new Uint8Array(16);
    cryptoApi.getRandomValues(bytes);

    // RFC 4122 version 4 bits
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;

    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }

  // Last-resort fallback for legacy/insecure contexts.
  const timestamp = Date.now().toString(16);
  const random = Math.random().toString(16).slice(2, 14);
  return `${timestamp.slice(0, 8)}-${random.slice(0, 4)}-4${random.slice(4, 7)}-a${random.slice(7, 10)}-${timestamp.slice(8)}${random.slice(10, 12)}`;
};

/** Marks a value written by the present scheme, which handles any text (names with accents). Values without it are read as before. */
const SCHEME = 'u8:';
const KEY_BYTES = new TextEncoder().encode(ENCRYPTION_KEY);
const toBinary = (bytes: Uint8Array): string => Array.from(bytes, (byte) => String.fromCharCode(byte)).join('');
const xor = (bytes: Uint8Array): Uint8Array => bytes.map((byte, i) => byte ^ KEY_BYTES[i % KEY_BYTES.length]);

/**
 * Obscures a value for the browser storage (it is not a secret: the key is in the page). The text is turned into UTF-8 bytes first, so a name such as "Nguyễn Thế Hoàng" is written
 * and read back as it was; the older scheme worked on characters, failed for any character beyond Latin-1 and stored the text as it was.
 */
export const encryptData = (data: string): string => {
  try {
    return SCHEME + btoa(toBinary(xor(new TextEncoder().encode(data))));
  } catch (error) {
    if (import.meta.env.DEV) console.error('Encryption error:', error);
    return data;
  }
};

export const decryptData = (encrypted: string): string => {
  if (encrypted.startsWith(SCHEME)) {
    try {
      const binary = atob(encrypted.slice(SCHEME.length));
      return new TextDecoder().decode(xor(Uint8Array.from(binary, (char) => char.charCodeAt(0))));
    } catch {
      return encrypted;
    }
  }
  // A value of the older scheme, or text that the older scheme could not encode and stored as it was: read as before. Text that is not Base64 is returned as it is (expected, not an error).
  try {
    const decoded = atob(encrypted);
    return Array.from(decoded)
      .map((char, i) => String.fromCharCode(char.charCodeAt(0) ^ ENCRYPTION_KEY.charCodeAt(i % ENCRYPTION_KEY.length)))
      .join('');
  } catch {
    return encrypted;
  }
};

/**
 * Secure token storage
 */
export const secureStorage = {
  setItem: (key: string, value: string, encrypt = true): void => {
    try {
      const stored = encrypt ? encryptData(value) : value;
      localStorage.setItem(key, stored);
    } catch (error) {
      if (import.meta.env.DEV) console.error('Storage set error:', error);
    }
  },

  getItem: (key: string, decrypt = true): string | null => {
    try {
      const stored = localStorage.getItem(key);
      if (!stored) return null;
      
      if (!decrypt) return stored;
      
      // Try to decrypt, if fails return null (not the corrupted data)
      try {
        return decryptData(stored);
      } catch (decryptError) {
        if (import.meta.env.DEV) console.error('Decrypt error for key:', key, decryptError);
        // Remove corrupted data
        localStorage.removeItem(key);
        return null;
      }
    } catch (error) {
      if (import.meta.env.DEV) console.error('Storage get error:', error);
      return null;
    }
  },

  removeItem: (key: string): void => {
    try {
      localStorage.removeItem(key);
    } catch (error) {
      if (import.meta.env.DEV) console.error('Storage remove error:', error);
    }
  },

  clear: (): void => {
    try {
      localStorage.clear();
    } catch (error) {
      if (import.meta.env.DEV) console.error('Storage clear error:', error);
    }
  },
};

/**
 * CSRF Token management
 */
export const csrfToken = {
  generate: (): string => {
    return safeRandomUUID();
  },

  store: (token: string): void => {
    sessionStorage.setItem('csrf_token', token);
  },

  get: (): string | null => {
    return sessionStorage.getItem('csrf_token');
  },

  validate: (token: string): boolean => {
    const stored = csrfToken.get();
    return stored === token;
  },
};

/**
 * Input validation helpers
 */
export const validators = {
  /**
   * Validate file upload
   */
  isValidFile: (
    file: File,
    allowedTypes: string[],
    maxSizeMB: number = 10
  ): { valid: boolean; error?: string } => {
    // Check file type
    if (!allowedTypes.includes(file.type)) {
      return { valid: false, error: 'Invalid file type' };
    }

    // Check file size
    const maxSizeBytes = maxSizeMB * 1024 * 1024;
    if (file.size > maxSizeBytes) {
      return { valid: false, error: `File size exceeds ${maxSizeMB}MB` };
    }

    return { valid: true };
  },

  /**
   * Validate URL
   */
  isValidUrl: (url: string, allowedProtocols: string[] = ['https:']): boolean => {
    try {
      const parsed = new URL(url);
      return allowedProtocols.includes(parsed.protocol);
    } catch {
      return false;
    }
  },

  /**
   * Sanitize filename
   */
  sanitizeFilename: (filename: string): string => {
    return filename.replace(/[^a-zA-Z0-9._-]/g, '_');
  },
};

/**
 * A trace of what this browser did (a session that timed out, a refused copy...), written to the console of a development build only.
 * It is NOT an audit record and nothing here is stored or sent: the Audit Trail is written by the server (sign-in, MFA, sign-out
 * and every change are recorded there).
 */
export const clientDiagnostics = {
  log: (action: string, details?: Record<string, unknown>): void => {
    if (!import.meta.env.DEV) return;
    console.debug('[client]', { timestamp: new Date().toISOString(), action, details, url: window.location.href });
  },
};
