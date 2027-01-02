'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { ADMIN_SESSION_COOKIE, isAdminSession } from '@/lib/admin-auth';
import { setUserLabel } from '@/lib/db';

export async function renameUser(id: string, value: string) {
    const session = (await cookies()).get(ADMIN_SESSION_COOKIE);
    if (!isAdminSession(session?.value)) return 'Sign in again to edit names.';
    if (typeof id !== 'string' || !id.trim() || typeof value !== 'string' || value.length > 80)
        return 'Enter a valid ID and a name of up to 80 characters.';
    try {
        await setUserLabel(id, value.trim());
    } catch {
        return 'Could not save the name. Try again.';
    }
    revalidatePath('/analyse');
    return '';
}
