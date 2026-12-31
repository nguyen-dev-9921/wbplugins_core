import { createHash, randomBytes } from 'node:crypto';
import type { Database } from '#db/client';
import { AppError } from '#errors/app-error';
import { ErrorCode } from '#errors/error-codes';
import type { AdminRepository, AdminRow } from './admin.repository';
import { hashPassword, verifyPassword } from './password';

export const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
export const MAX_FAILED_ATTEMPTS = 6;
export const LOCK_DURATION_MS = 60 * 60 * 1000;
const SESSION_TOKEN_BYTES = 32;

export interface AdminAuthServiceDeps {
  db: Database;
  repo: AdminRepository;
  now: () => Date;
}

export interface AdminIdentity {
  adminId: number;
  email: string;
}

export interface AdminSession extends AdminIdentity {
  token: string;
  expiresAt: Date;
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export class AdminAuthService {
  readonly #deps: AdminAuthServiceDeps;
  #decoyHash: Promise<string> | null = null;

  constructor(deps: AdminAuthServiceDeps) {
    this.#deps = deps;
  }

  async login(email: string, password: string, ip: string): Promise<AdminSession> {
    const attempt = await this.#reserveAttempt(ip);
    const { db, repo } = this.#deps;
    const admin = await repo.findByEmail(db, normalizeEmail(email));
    const isValid = await verifyPassword(password, admin?.passwordHash ?? (await this.#decoy()));
    if (!admin || !isValid) {
      const isLastAttempt = attempt >= MAX_FAILED_ATTEMPTS;
      throw new AppError(isLastAttempt ? ErrorCode.ADMIN_LOCKED : ErrorCode.ADMIN_LOGIN_FAILED);
    }
    await repo.clearAttempts(db, ip);
    return this.#openSession(admin);
  }

  async authenticate(token: string): Promise<AdminIdentity> {
    const { db, repo, now } = this.#deps;
    const session = await repo.findSession(db, hashToken(token));
    if (!session || session.expiresAt <= now()) {
      throw new AppError(ErrorCode.ADMIN_SESSION_INVALID);
    }
    return { adminId: session.adminId, email: session.email };
  }

  async logout(token: string): Promise<void> {
    await this.#deps.repo.deleteSession(this.#deps.db, hashToken(token));
  }

  async createAccount(email: string, password: string): Promise<boolean> {
    const { db, repo } = this.#deps;
    return repo.insertIfEmailFree(db, normalizeEmail(email), await hashPassword(password));
  }

  async changePassword(email: string, password: string): Promise<boolean> {
    const { db, repo } = this.#deps;
    const admin = await repo.findByEmail(db, normalizeEmail(email));
    if (!admin) return false;
    const passwordHash = await hashPassword(password);
    await db.transaction(async (tx) => {
      await repo.updatePassword(tx, admin.id, passwordHash);
      await repo.deleteSessionsOf(tx, admin.id);
      await repo.clearAllAttempts(tx);
    });
    return true;
  }

  async listEmails(): Promise<string[]> {
    const admins = await this.#deps.repo.list(this.#deps.db);
    return admins.map((admin) => admin.email);
  }

  async #reserveAttempt(ip: string): Promise<number> {
    const { db, repo, now } = this.#deps;
    await repo.deleteExpiredAttempts(db, now());
    const attempt = await repo.reserveAttempt(db, ip, {
      maxAttempts: MAX_FAILED_ATTEMPTS,
      expiresAt: new Date(now().getTime() + LOCK_DURATION_MS),
    });
    if (attempt === null) throw new AppError(ErrorCode.ADMIN_LOCKED);
    return attempt;
  }

  #decoy(): Promise<string> {
    this.#decoyHash ??= hashPassword(randomBytes(SESSION_TOKEN_BYTES).toString('hex'));
    return this.#decoyHash;
  }

  async #openSession(admin: AdminRow): Promise<AdminSession> {
    const { db, repo, now } = this.#deps;
    const token = randomBytes(SESSION_TOKEN_BYTES).toString('base64url');
    const expiresAt = new Date(now().getTime() + SESSION_TTL_MS);
    await repo.deleteExpiredSessions(db, now());
    await repo.insertSession(db, { tokenHash: hashToken(token), adminId: admin.id, expiresAt });
    return { adminId: admin.id, email: admin.email, token, expiresAt };
  }
}
