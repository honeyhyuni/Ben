import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { users, accounts, accountMembers, localCredentials } from "@/db/schema";
import { consumePhoneVerification } from "@/lib/auth/phone-verification";
import { hashPassword } from "@/lib/auth/password";
import { revokeMemberSessions } from "@/lib/auth/session-store";
import { AppError } from "@/lib/http";
import { audit } from "./audit";
export const recoveryInput = z.object({ phone: z.string().max(30), verificationToken: z.string().min(32).max(128) }).strict();
export const resetInput = recoveryInput.extend({ memberId: z.uuid(), newPassword: z.string().min(10).max(128) }).strict();
export async function findAccount(input: z.infer<typeof recoveryInput>) {
    const phone = await consumePhoneVerification(input.verificationToken, input.phone, "ACCOUNT_RECOVERY");
    const items = await getDb().select({ memberId: accountMembers.id, email: users.email, loginId: localCredentials.loginId, accountCode: accounts.code, memberType: accountMembers.type, authMethod: accountMembers.authMethod }).from(users).innerJoin(accountMembers, eq(accountMembers.userId, users.id)).innerJoin(accounts, eq(accounts.id, accountMembers.accountId)).leftJoin(localCredentials, eq(localCredentials.memberId, accountMembers.id)).where(and(eq(users.phone, phone), eq(users.status, "ACTIVE"), eq(accountMembers.status, "ACTIVE"), eq(accounts.active, true)));
    return { items };
}
export async function resetPassword(input: z.infer<typeof resetInput>) {
    const phone = await consumePhoneVerification(input.verificationToken, input.phone, "PASSWORD_RESET");
    const passwordHash = await hashPassword(input.newPassword);
    return getDb().transaction(async (tx) => {
        const [candidate] = await tx.select({ userId: users.id, accountId: accountMembers.accountId }).from(users).innerJoin(accountMembers, eq(users.id, accountMembers.userId)).where(and(eq(users.phone, phone), eq(accountMembers.id, input.memberId), eq(users.status, "ACTIVE")));
        if (!candidate)
            throw new AppError(400, "RECOVERY_NOT_AVAILABLE", "재설정할 계정을 확인하세요.");
        const [account] = await tx.select().from(accounts).where(eq(accounts.id, candidate.accountId)).for("update");
        const [u] = await tx.select().from(users).where(eq(users.id, candidate.userId)).for("update");
        const [m] = await tx.select().from(accountMembers).where(eq(accountMembers.id, input.memberId));
        if (!account?.active || u.status !== "ACTIVE" || u.phone !== phone || !m || m.status !== "ACTIVE" || m.authMethod === "SSO_ONLY")
            throw new AppError(400, "RECOVERY_NOT_AVAILABLE", "자체 로그인 가능한 활성 계정을 확인하세요.");
        const [credential] = await tx.select().from(localCredentials).where(eq(localCredentials.memberId, m.id));
        if (!credential)
            throw new AppError(400, "RECOVERY_NOT_AVAILABLE", "자체 로그인 계정이 아닙니다.");
        const memberships = await tx.select({ id: accountMembers.id }).from(accountMembers).where(eq(accountMembers.userId, u.id)).orderBy(asc(accountMembers.id));
        for (const member of memberships)
            await revokeMemberSessions(member.id);
        await tx.update(localCredentials).set({ passwordHash, passwordChangedAt: new Date(), failedAttempts: 0, lockedUntil: null }).where(eq(localCredentials.memberId, m.id));
        await audit(tx, u.id, "AUTH", "PASSWORD_RESET", u.id);
        return { reset: true };
    });
}
