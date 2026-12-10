import crypto from 'node:crypto';

export const USER_ROLES = Object.freeze({
  VIEWER: 'VIEWER',
  QA_ANALYST: 'QA_ANALYST',
  QA_APPROVER: 'QA_APPROVER',
});

export const ALL_ROLES = Object.freeze(Object.values(USER_ROLES));

// Synthetic demonstration accounts only; hashes use per-process random salts via scrypt.
const DEMO_PASSCODE = process.env.DEMO_OPERATOR_PASSCODE || 'RecallPilot-Demo-2026!';

function hashDemoSecret(plainText) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plainText, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifySecretHash(plainText, storedHash) {
  if (!plainText || !storedHash || !storedHash.includes(':')) {
    return false;
  }
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(plainText, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(derived, keyBuf);
}

const SYNTHETIC_OPERATORS = [
  {
    actorId: 'USR-APPROVER-01',
    name: 'Priya Nair',
    email: 'priya.nair@recallpilot.demo',
    role: USER_ROLES.QA_APPROVER,
    title: 'QA Director & Authorized Recall Approver',
    passwordHash: hashDemoSecret(DEMO_PASSCODE),
    isSynthetic: true,
  },
  {
    actorId: 'USR-ANALYST-01',
    name: 'Arjun Mehta',
    email: 'arjun.mehta@recallpilot.demo',
    role: USER_ROLES.QA_ANALYST,
    title: 'Supply-Chain Safety Analyst',
    passwordHash: hashDemoSecret(DEMO_PASSCODE),
    isSynthetic: true,
  },
  {
    actorId: 'USR-VIEWER-01',
    name: 'Meera Rao',
    email: 'meera.rao@recallpilot.demo',
    role: USER_ROLES.VIEWER,
    title: 'Regulatory Compliance Observer',
    passwordHash: hashDemoSecret(DEMO_PASSCODE),
    isSynthetic: true,
  },
];

export function sanitizeOperatorProfile(op) {
  if (!op) return null;
  return {
    actorId: op.actorId,
    name: op.name,
    email: op.email,
    role: op.role,
    title: op.title,
    isSynthetic: Boolean(op.isSynthetic),
  };
}

export function listPublicOperators() {
  return SYNTHETIC_OPERATORS.map(sanitizeOperatorProfile);
}

export function findOperatorById(actorId) {
  if (!actorId) return null;
  return SYNTHETIC_OPERATORS.find((op) => op.actorId === actorId) || null;
}

export function authenticateOperatorCredentials({ identifier, email, password }) {
  const lookup = String(identifier || email || '').trim().toLowerCase();
  if (!lookup || !password) {
    return null;
  }

  const operator = SYNTHETIC_OPERATORS.find(
    (op) => op.email.toLowerCase() === lookup || op.actorId.toLowerCase() === lookup
  );
  if (!operator) {
    return null;
  }

  const isMatch = verifySecretHash(String(password), operator.passwordHash);
  if (!isMatch) {
    return null;
  }

  return sanitizeOperatorProfile(operator);
}
