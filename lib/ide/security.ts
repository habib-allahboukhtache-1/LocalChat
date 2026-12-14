import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

export interface IdeSessionInfo {
  token: string;
  sidecarPort: number;
}

const SESSION_DIR = path.join(process.cwd(), '.localchat');
const SESSION_FILE = path.join(SESSION_DIR, 'ide-session.json');
const DEFAULT_SIDECAR_PORT = Number(process.env.LOCALCHAT_IDE_SIDECAR_PORT || 3098);

declare global {
  var __localchatIdeSession: IdeSessionInfo | undefined;
}

export function getIdeSession(): IdeSessionInfo {
  if (globalThis.__localchatIdeSession) {
    return globalThis.__localchatIdeSession;
  }

  try {
    if (fs.existsSync(SESSION_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(SESSION_FILE, 'utf8')) as Partial<IdeSessionInfo>;
      if (parsed.token && typeof parsed.token === 'string' && parsed.token.length >= 32) {
        const session: IdeSessionInfo = {
          token: parsed.token,
          sidecarPort: typeof parsed.sidecarPort === 'number' ? parsed.sidecarPort : DEFAULT_SIDECAR_PORT,
        };
        globalThis.__localchatIdeSession = session;
        return session;
      }
    }
  } catch {
    // Regenerate if unreadable
  }

  fs.mkdirSync(SESSION_DIR, { recursive: true });
  const session: IdeSessionInfo = {
    token: crypto.randomBytes(32).toString('hex'),
    sidecarPort: DEFAULT_SIDECAR_PORT,
  };
  fs.writeFileSync(SESSION_FILE, JSON.stringify(session, null, 2), { mode: 0o600 });
  globalThis.__localchatIdeSession = session;
  return session;
}

function isLocalHostname(hostHeader: string | null): boolean {
  if (!hostHeader) return false;
  const hostname = hostHeader.split(':')[0]?.toLowerCase();
  return hostname === '127.0.0.1' || hostname === 'localhost' || hostname === '[::1]';
}

function isLocalOrigin(originHeader: string | null): boolean {
  if (!originHeader) return true; // Non-browser / same-origin server calls may omit Origin
  try {
    const url = new URL(originHeader);
    const hostname = url.hostname.toLowerCase();
    return (
      (url.protocol === 'http:' || url.protocol === 'https:') &&
      (hostname === '127.0.0.1' || hostname === 'localhost' || hostname === '[::1]')
    );
  } catch {
    return false;
  }
}

export function validateTokenValue(provided: string | null): boolean {
  if (!provided) return false;
  const expected = getIdeSession().token;
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function validateLocalRequest(
  request: Request,
  options: { requireToken?: boolean } = {}
): { ok: true } | { ok: false; status: number; error: string } {
  const { requireToken = true } = options;

  const hostHeader = request.headers.get('host');
  if (!isLocalHostname(hostHeader)) {
    return { ok: false, status: 403, error: 'Forbidden host' };
  }

  const originHeader = request.headers.get('origin');
  if (!isLocalOrigin(originHeader)) {
    return { ok: false, status: 403, error: 'Forbidden origin' };
  }

  if (requireToken) {
    const token = request.headers.get('x-ide-token');
    if (!validateTokenValue(token)) {
      return { ok: false, status: 401, error: 'Invalid or missing IDE session token' };
    }
  }

  return { ok: true };
}
