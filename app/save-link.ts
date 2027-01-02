'use server';

import { RESPONSE_MODES, isOutputLanguage } from '@/lib/context';
import { storeLink } from '@/lib/db';
import type { LinkSettings } from '@/lib/share';

export async function saveLink(input: LinkSettings) {
	if (!input || typeof input.name !== 'string' || input.name.length > 80 ||
		typeof input.message !== 'string' || input.message.length > 600 ||
		!RESPONSE_MODES.includes(input.mode) || !isOutputLanguage(input.language) ||
		!Number.isInteger(input.intensity) || input.intensity < 1 || input.intensity > 5)
		return false;

	try {
		await storeLink(input);
		return true;
	} catch {
		return false;
	}
}
