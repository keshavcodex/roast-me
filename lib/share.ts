import type { OutputLanguage, ResponseMode } from './context';

export interface LinkSettings {
	name: string;
	message: string;
	mode: ResponseMode;
	language: OutputLanguage;
	intensity: number;
}

export function buildShareUrl({ name, message, mode, language, intensity }: LinkSettings) {
	const query = new URLSearchParams({ vibe: mode, language, intensity: String(intensity) });
	if (name.trim()) query.set('name', name.trim());
	if (message) query.set('message', message);
	return `https://roastbro.netlify.app/?${query}`;
}
