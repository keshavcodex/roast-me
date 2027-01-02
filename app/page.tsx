'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';

import Alert from '@mui/material/Alert';
import Accordion from '@mui/material/Accordion';
import AccordionDetails from '@mui/material/AccordionDetails';
import AccordionSummary from '@mui/material/AccordionSummary';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import TextField from '@mui/material/TextField';
import LinkIcon from '@mui/icons-material/Link';
import Container from '@mui/material/Container';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import Typography from '@mui/material/Typography';

import { saveLink } from './save-link';
import { buildShareUrl } from '@/lib/share';
import Footer from '@/components/Footer';
import Header from '@/components/Header';
import LoadingState from '@/components/LoadingState';
import RoastInput from '@/components/RoastInput';
import RoastResult from '@/components/RoastResult';
import AppShell from '@/components/AppShell';

import { roastExcuse } from '@/lib/api';
import { LiveRoastController } from '@/lib/live-roast';

import {
	isOutputLanguage,
	OUTPUT_LANGUAGES,
	RESPONSE_MODES,
	type OutputLanguage,
	type ResponseMode
} from '@/lib/context';

import type { LiveRoastPhase } from '@/types/live';

const headings: Record<ResponseMode, [string, string]> = {
	roast: ['Ready to get', 'roasted?'],
	motivate: ['Need a', 'boost?'],
	comfort: ['Need a', 'hug?'],
	senti: ['Feeling', 'deep?'],
	'savage-motivation': ['Need a', 'push?'],
	dramatic: ['Cue the', 'drama!'],
	jealous: ['Feeling', 'green?'],
	heartbroken: ['Heart', 'aching?'],
	angry: ['Need to', 'vent?'],
	chaotic: ['Ready for', 'chaos?']
};

const errorCopy = {
	configuration:
		'The response server is still putting its gloves on. Try again in a bit.',
	network: 'Even the response server is tired. Try again.',
	timeout: 'Your request took too long. Try again.',
	server:
		'The response server is having a tiny emotional breakdown. Try again.',
	response: 'The response came back incomprehensible. Honestly, relatable.'
};

export default function Page() {
	return (
		<Suspense fallback={<Home />}>
			<HomeFromQuery />
		</Suspense>
	);
}

function HomeFromQuery() {
	const params = useSearchParams();
	const message = params.get('message')?.slice(0, 600) ?? '';
	const name = params.get('name')?.trim().slice(0, 80);
	const requestedLanguage = params.get('language')?.trim().toLowerCase();
	const language = isOutputLanguage(requestedLanguage) ? requestedLanguage : 'auto';
	const level = Number(params.get('intensity'));
	const intensity = Number.isInteger(level) && level >= 1 && level <= 5 ? level : 3;
	const vibe = params.get('vibe')?.trim().toLowerCase();
	const mode = RESPONSE_MODES.find(item => item === vibe) ?? 'roast';

	return (
		<Home
			key={JSON.stringify([mode, message, name, language, intensity])}
			initialIntensity={intensity}
			initialLanguage={language}
			initialName={name}
			initialMessage={message}
			initialMode={mode}
		/>
	);
}

function Home({
	initialIntensity = 3,
	initialLanguage = 'auto',
	initialName = '',
	initialMessage = '',
	initialMode = 'roast'
}: {
	initialIntensity?: number;
	initialLanguage?: OutputLanguage;
	initialName?: string;
	initialMessage?: string;
	initialMode?: ResponseMode;
}) {
	const [name, setName] = useState(initialName);
	const [message, setMessage] = useState(initialMessage);
	const [mode, setMode] = useState<ResponseMode>(initialMode);
	const [outputLanguage, setOutputLanguage] = useState<OutputLanguage>(initialLanguage);
	const [intensity, setIntensity] = useState(initialIntensity);

	const [roast, setRoast] = useState<string | null>(null);

	const [error, setError] = useState<string | null>(null);

	const [isLoading, setIsLoading] = useState(false);

	const [phase, setPhase] = useState<LiveRoastPhase>('complete');

	const [progress, setProgress] = useState(0);

	const [audioStarted, setAudioStarted] = useState(false);

	const [needsTap, setNeedsTap] = useState(false);

	const [audioUnavailable, setAudioUnavailable] = useState(false);

	const sessionRef = useRef<LiveRoastController | null>(null);

	const pendingTranscriptRef = useRef('');

	const audioStartedRef = useRef(false);

	const loadingRef = useRef(false);

	useEffect(() => () => sessionRef.current?.close(), []);

	async function handleRoast() {
		if (loadingRef.current) return;

		loadingRef.current = true;

		const trimmedMessage = message.trim();

		setError(null);
		setRoast(null);
		setProgress(0);
		setAudioStarted(false);
		setNeedsTap(false);
		setAudioUnavailable(false);

		sessionRef.current?.close();

		pendingTranscriptRef.current = '';
		audioStartedRef.current = false;

		if (!trimmedMessage) {
			setError('Give me something first.');

			loadingRef.current = false;
			return;
		}

		setIsLoading(true);

		let handledAudioFailure = false;

		const fallBackToText = async () => {
			if (handledAudioFailure) return;

			handledAudioFailure = true;

			sessionRef.current?.close();

			setAudioUnavailable(true);

			try {
				const response = await roastExcuse(
					trimmedMessage,
					intensity,
					mode,
					outputLanguage,
					name
				);

				setRoast(response.roast);
			} catch (caught) {
				const kind =
					caught instanceof Error && 'kind' in caught
						? (
								caught as {
									kind?: keyof typeof errorCopy;
								}
							).kind
						: undefined;

				setError(kind ? errorCopy[kind] : errorCopy.network);
			} finally {
				setIsLoading(false);
				loadingRef.current = false;
			}
		};

		const persistAudioResponse = async () => {
			const transcript = pendingTranscriptRef.current.trim();

			if (!transcript) return;

			try {
				await fetch('/api/v1/audio-session', {
					method: 'POST',
					headers: {
						'Content-Type': 'application/json'
					},
					body: JSON.stringify({
						kind: 'persist',
						name,
						message: trimmedMessage,
						response: transcript,
						intensity,
						mode,
						language: outputLanguage
					})
				});
			} catch (caught) {
				console.warn('Audio response persistence failed.', caught);
			}
		};

		const controller = new LiveRoastController({
			onPhase: setPhase,

			onAudioStart: () => {
				audioStartedRef.current = true;

				setAudioStarted(true);
				setIsLoading(false);

				loadingRef.current = false;

				setRoast(pendingTranscriptRef.current);
			},

			onTranscript: (text) => {
				pendingTranscriptRef.current += text;

				if (audioStartedRef.current && sessionRef.current === controller) {
					setRoast(pendingTranscriptRef.current);
				}
			},

			onProgress: setProgress,

			onAutoplayBlocked: () => setNeedsTap(true),

			onComplete: () => {
				setIsLoading(false);
				loadingRef.current = false;
			},

			onGenerationComplete: persistAudioResponse,

			onError: () => {
				void fallBackToText();
			}
		});

		sessionRef.current = controller;

		try {
			await controller.start(trimmedMessage, intensity, mode, outputLanguage, name);
		} catch {
			await fallBackToText();
		}
	}

	const [showLink, setShowLink] = useState(false);
	const [copyStatus, setCopyStatus] = useState('');
	const settings = { name, message, mode, language: outputLanguage, intensity };
	const shareUrl = buildShareUrl(settings);
	const [saveError, setSaveError] = useState('');

	async function recordLink() {
		try {
			if (await saveLink(settings)) {
				setSaveError('');
				return;
			}
		} catch {
			// A network error should never prevent copying the URL.
		}
		setSaveError(shareUrl);
	}

	useEffect(() => {
		setCopyStatus('');
	}, [shareUrl]);

	async function copyLink() {
		void recordLink();
		try {
			await navigator.clipboard.writeText(shareUrl);
			setCopyStatus('Link copied');
		} catch {
			setCopyStatus('Select the link above to copy it manually.');
		}
	}

	function handleAgain() {
		setMessage('');
		setRoast(null);
		setError(null);
		setIsLoading(false);

		loadingRef.current = false;

		sessionRef.current?.close();
		sessionRef.current = null;

		pendingTranscriptRef.current = '';
		audioStartedRef.current = false;

		setAudioStarted(false);
		setAudioUnavailable(false);
		setNeedsTap(false);
		setProgress(0);

		document.getElementById('excuse')?.focus();
	}

	return (
		<AppShell mode={mode}>
			<Header
				mode={mode}
				intensity={intensity}
				onIntensityChange={setIntensity}
			/>

			<Box
				component='section'
				aria-labelledby='hero-heading'
				sx={{
					flex: 1,
					display: 'flex',
					flexDirection: 'column',
					alignItems: 'center',
					textAlign: 'center',
					py: { xs: 2, sm: 8, md: 14 }
				}}
			>
				<Typography
					variant='caption'
					sx={{
						display: { xs: 'none', sm: 'flex' },
						alignItems: 'center',
						gap: 1,
						color: 'secondary.main',
						fontWeight: 900,
						letterSpacing: '.18em'
					}}
				>
					<Box
						component='span'
						sx={{
							width: 7,
							height: 7,
							borderRadius: '50%',
							bgcolor: 'primary.main',
							boxShadow: '0 0 15px #ff492e'
						}}
					/>
					YOUR WORDS, YOUR VIBE
				</Typography>

				<Typography
					id='hero-heading'
					variant='h1'
					sx={{
						mt: { xs: 0, sm: 3 },
						mb: { xs: 0, sm: 2.25 },
						fontSize: {
							xs: 'clamp(1.4rem, 7vw, 2rem)',
							sm: '4rem',
							md: 'clamp(6.25rem, 12vw, 8.9rem)'
						},
						textTransform: 'uppercase'
					}}
				>
					{headings[mode][0]}{' '}
					<Box
						component='em'
						sx={{
							color: 'primary.main',
							fontStyle: 'normal',
							textShadow: '3px 4px 0 #7a190e, 0 0 40px rgba(255,73,46,.25)'
						}}
					>
						{headings[mode][1]}
					</Box>
				</Typography>

				<Typography
					variant='body1'
					sx={{
						display: { xs: 'none', sm: 'block' },
						maxWidth: 440,
						color: 'text.secondary',
						fontSize: {
							xs: 17,
							sm: 20
						},
						lineHeight: 1.45
					}}
				>
					{mode === 'motivate'
						? 'Tell us what’s on your mind for a personal pep talk.'
						: 'Pick a personality. Say whatever is on your mind.'}
				</Typography>

				<Container
					disableGutters
					maxWidth='sm'
					sx={{
						mt: { xs: 2, sm: 6.5 },
						textAlign: 'left'
					}}
				>
					{/* <Accordion
						disableGutters
						sx={{
							mb: 2,
							borderRadius: 2,
							background: 'rgba(255,255,255,.04)',
							border: '1px solid rgba(255,255,255,.08)',
							'&:before': {
								display: 'none'
							}
						}}
					> */}
						{/* <AccordionSummary
							expandIcon={<ExpandMoreIcon />}
							sx={{
								minHeight: 52,
								'& .MuiAccordionSummary-content': {
									my: 1
								}
							}}
						> */}
							<Box>
								<Typography
									variant='caption'
									sx={{
										display: 'block',
										color: 'text.secondary',
										fontWeight: 700,
										letterSpacing: '.08em',
										mb: 0.5
									}}
								>
									OUTPUT LANGUAGE
								</Typography>

								{/* <Typography
									variant='body2'
									sx={{
										fontWeight: 700,
										textTransform: 'capitalize'
									}}
								>
									{outputLanguage === 'auto' ? 'Auto' : outputLanguage}
								</Typography> */}
							</Box>
						{/* </AccordionSummary> */}

						{/* <AccordionDetails> */}
							<Box
								sx={{
									display: 'grid',
									gridTemplateColumns: {
										xs: '1fr 1fr',
										sm: 'repeat(4, 1fr)'
									},
									gap: 1,
									my: 1
								}}
							>
								{OUTPUT_LANGUAGES.map((language) => (
									<Box
										key={language.value}
										aria-pressed={outputLanguage === language.value}
										component='button'
										type='button'
										onClick={() =>
											setOutputLanguage(language.value)
										}
										sx={{
											border: '1px solid',
											borderColor:
												outputLanguage === language.value
													? 'primary.main'
													: 'rgba(255,255,255,.12)',
											background:
												outputLanguage === language.value
													? 'rgba(160, 112, 0, 0.36)'
													: 'transparent',
											color: 'inherit',
											borderRadius: 1.5,
											padding: '10px 8px',
											cursor: 'pointer',
											font: 'inherit',
											fontWeight: 700,
											transition: 'all .15s ease',
											'&:hover': {
												borderColor: 'primary.main'
											}
										}}
									>
										{language.label}
									</Box>
								))}
							</Box>
						{/* </AccordionDetails>
					</Accordion> */}
					<RoastInput
						name={name}
						onNameChange={setName}
						message={message}
						mode={mode}
						onModeChange={setMode}
						onMessageChange={setMessage}
						onSubmit={handleRoast}
						disabled={isLoading}
					/>

					<Button
						fullWidth
						startIcon={<LinkIcon />}
						aria-expanded={showLink}
						onClick={() => {
							if (!showLink) void recordLink();
							setShowLink(!showLink);
							setCopyStatus('');
						}}
						sx={{ mt: 2, minHeight: 44 }}
					>
						{showLink ? 'Hide link' : 'Share link'}
					</Button>
					{!showLink && (
						<Typography component="p" variant="caption" align="center" color="text.secondary">
							Sharing saves the link, including the name and message, for admins.
						</Typography>
					)}
					{showLink && (
						<Box sx={{ mt: 1 }}>
							<Box sx={{ display: 'flex', gap: 1 }}>
								<TextField
									fullWidth
									size="small"
									label="Shareable link"
									value={shareUrl}
									slotProps={{ input: { readOnly: true } }}
									onFocus={event => event.target.select()}
								/>
								<Button variant="outlined" onClick={copyLink}>Copy</Button>
							</Box>
							<Typography role="status" variant="caption" color="text.secondary">
								{saveError === shareUrl && 'Could not save link. '}
								{copyStatus || 'Links are saved for admins. Anyone with the link can read its contents.'}
							</Typography>
						</Box>
					)}

					{isLoading && !audioStarted && !audioUnavailable && <LoadingState />}

					{error && (
						<Alert
							severity='error'
							sx={{
								mt: 2,
								borderLeft: '3px solid',
								borderColor: 'error.main',
								bgcolor: 'rgba(255,73,46,.1)',
								color: '#ffd0c9'
							}}
						>
							{error}
						</Alert>
					)}

					{(audioStarted || audioUnavailable) && (
						<RoastResult
							roast={roast ?? ''}
							phase={phase}
							progress={progress}
							needsTap={needsTap}
							audioUnavailable={audioUnavailable}
							onPlay={() => sessionRef.current?.play()}
							onPause={() => sessionRef.current?.pause()}
							onReplay={() => sessionRef.current?.replay()}
							onVolumeChange={(value) => sessionRef.current?.setVolume(value)}
							onAgain={handleAgain}
						/>
					)}
				</Container>
			</Box>
		</AppShell>
	);
}
