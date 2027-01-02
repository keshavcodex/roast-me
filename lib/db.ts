import { buildShareUrl, type LinkSettings } from './share';
import { MongoClient, type Db, type Filter } from 'mongodb';

import type { ResponseMode } from '@/lib/context';

export interface RoastRecordInput {
	recipientName?: unknown;
	userId: string;
	request: string;
	response: string;
	mode: ResponseMode;
}

export interface RoastDocument {
	recipientName?: string;
	userId: string;
	request: string;
	response: string;
	mode: ResponseMode;
	createdAt: Date;
}

const ROASTS_COLLECTION = 'roasts';
const DEFAULT_DB_NAME = 'roast_me';

declare global {
	var _mongoClient: MongoClient | undefined;
	var _mongoDb: Db | undefined;
}

function getMongoUri(): string {
	const mongoUri = process.env.MONGODB_URI;

	if (!mongoUri) {
		throw new Error(
			'MONGODB_URI is not configured.'
		);
	}

	return mongoUri;
}

async function getDb(): Promise<Db> {
	if (global._mongoDb) {
		return global._mongoDb;
	}

	let client: MongoClient;

	if (global._mongoClient) {
		client = global._mongoClient;
	} else {
		client = new MongoClient(
			getMongoUri()
		);

		await client.connect();

		global._mongoClient = client;
	}

	const dbName =
		process.env.MONGODB_DB_NAME ||
		DEFAULT_DB_NAME;

	const database = client.db(dbName);

	global._mongoDb = database;

	await database
		.collection(ROASTS_COLLECTION)
		.createIndexes([
			{
				key: { userId: 1 },
				name: 'idx_roasts_userId'
			},
			{
				key: { createdAt: -1 },
				name: 'idx_roasts_createdAt'
			},
			{
				key: { mode: 1 },
				name: 'idx_roasts_mode'
			}
		]);

	return database;
}

export async function saveRoastRecord(
	input: RoastRecordInput
): Promise<void> {
	const database = await getDb();

	await database
		.collection(ROASTS_COLLECTION)
		.insertOne({
			recipientName: typeof input.recipientName === 'string'
				? input.recipientName.trim().slice(0, 80) : '',
			userId: input.userId,
			request: input.request,
			response: input.response,
			mode: input.mode,
			createdAt: new Date()
		});
}

export async function getUniqueUserCount(): Promise<number> {
	const database = await getDb();

	const result = await database
		.collection(ROASTS_COLLECTION)
		.aggregate([
			{ $group: { _id: '$userId' } },
			{ $count: 'count' }
		])
		.toArray();

	return result[0]?.count ?? 0;
}

export async function getTotalRoasts(): Promise<number> {
	const database = await getDb();

	return database
		.collection(ROASTS_COLLECTION)
		.countDocuments();
}

export async function getRoastDocuments(
	skip = 0,
	limit = 25,
	search = ''
): Promise<RoastDocument[]> {
	const database = await getDb();

	const filter: Filter<RoastDocument> = searchFilter(search, ['recipientName', 'request', 'response', 'userId', 'mode']);
	if (search) {
		const ids = await database.collection<UserLabel>('user_labels')
			.distinct('_id', searchFilter(search, ['name']));
		if (ids.length) filter.$or?.push({ userId: { $in: ids } });
	}
	return database
		.collection<RoastDocument>(ROASTS_COLLECTION)
		.find(
			filter,
			{
				projection: {
					_id: 0,
					userId: 1,
					recipientName: 1,
					request: 1,
					response: 1,
					mode: 1,
					createdAt: 1
				}
			}
		)
		.sort({
			createdAt: -1,
			_id: -1
		})
		.skip(skip)
		.limit(limit)
		.toArray();
}

export async function getRoastsPerUser(): Promise<
	Array<{ userId: string; count: number }>
> {
	const database = await getDb();

	return database
		.collection(ROASTS_COLLECTION)
		.aggregate([
			{
				$group: {
					_id: '$userId',
					count: { $sum: 1 }
				}
			},
			{
				$sort: {
					count: -1,
					_id: 1
				}
			},
			{
				$project: {
					_id: 0,
					userId: '$_id',
					count: 1
				}
			}
		])
		.toArray() as Promise<
		Array<{ userId: string; count: number }>
	>;
}

export async function getRoastsGeneratedToday(): Promise<number> {
	const startOfDay = new Date();

	startOfDay.setHours(0, 0, 0, 0);

	const database = await getDb();

	return database
		.collection(ROASTS_COLLECTION)
		.countDocuments({
			createdAt: { $gte: startOfDay }
		});
}

export async function getRoastsGeneratedLast7Days(): Promise<number> {
	const startOfWindow = new Date();

	startOfWindow.setDate(
		startOfWindow.getDate() - 6
	);

	startOfWindow.setHours(0, 0, 0, 0);

	const database = await getDb();

	return database
		.collection(ROASTS_COLLECTION)
		.countDocuments({
			createdAt: { $gte: startOfWindow }
		});
}

export async function getDailyUniqueUsers(): Promise<
	Array<{ date: string; count: number }>
> {
	const startOfWindow = new Date();

	startOfWindow.setDate(
		startOfWindow.getDate() - 6
	);

	startOfWindow.setHours(0, 0, 0, 0);

	const database = await getDb();

	return database
		.collection(ROASTS_COLLECTION)
		.aggregate([
			{
				$match: {
					createdAt: {
						$gte: startOfWindow
					}
				}
			},
			{
				$group: {
					_id: {
						$dateToString: {
							format: '%Y-%m-%d',
							date: '$createdAt'
						}
					},
					users: {
						$addToSet: '$userId'
					}
				}
			},
			{
				$project: {
					_id: 0,
					date: '$_id',
					count: {
						$size: '$users'
					}
				}
			},
			{
				$sort: { date: 1 }
			}
		])
		.toArray() as Promise<
		Array<{ date: string; count: number }>
	>;
}

export async function getRoastAnalytics(): Promise<{
	totalRoasts: number;
	uniqueUsers: number;
	roastsPerUser: Array<{
		userId: string;
		count: number;
	}>;
	roastsGeneratedToday: number;
	roastsGeneratedLast7Days: number;
	dailyUniqueUsers: Array<{
		date: string;
		count: number;
	}>;
}> {
	const [
		totalRoasts,
		uniqueUsers,
		roastsPerUser,
		roastsGeneratedToday,
		roastsGeneratedLast7Days,
		dailyUniqueUsers
	] = await Promise.all([
		getTotalRoasts(),
		getUniqueUserCount(),
		getRoastsPerUser(),
		getRoastsGeneratedToday(),
		getRoastsGeneratedLast7Days(),
		getDailyUniqueUsers()
	]);

	return {
		totalRoasts,
		uniqueUsers,
		roastsPerUser,
		roastsGeneratedToday,
		roastsGeneratedLast7Days,
		dailyUniqueUsers
	};
}

export async function closeMongoConnection(): Promise<void> {
	if (global._mongoClient) {
		await global._mongoClient.close();

		global._mongoClient = undefined;
		global._mongoDb = undefined;
	}
}
function searchFilter(search: string, fields: string[]) {
	if (!search) return {};
	const pattern = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
	return { $or: fields.map(field => ({ [field]: pattern })) };
}

interface SavedLink {
	_id: string;
	recipientName: string;
	request: string;
	mode: ResponseMode;
	language: string;
	intensity: number;
	createdAt: Date;
}

async function links() {
	return (await getDb()).collection<SavedLink>('share_links');
}

export async function storeLink(settings: LinkSettings) {
	const collection = await links();
	await collection.updateOne(
		{ _id: buildShareUrl(settings) },
		{ $setOnInsert: {
			recipientName: settings.name.trim(),
			request: settings.message,
			mode: settings.mode,
			language: settings.language,
			intensity: settings.intensity,
			createdAt: new Date()
		} },
		{ upsert: true }
	);
}

export async function countLinks() {
	return (await links()).countDocuments();
}

export async function getLinks(skip: number, limit: number, search: string) {
	const rows = await (await links())
		.find(searchFilter(search, ['recipientName', 'request', 'mode', 'language']))
		.sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).toArray();
	return rows.map(({ _id, ...row }) => ({ ...row, url: _id }));
}

interface UserLabel {
	_id: string;
	name: string;
}

export async function getUserLabels() {
	const db = await getDb();
	return db.collection<UserLabel>('user_labels').find({}, {
		projection: { _id: 1, name: 1 }
	}).toArray();
}

export async function setUserLabel(userId: string, name: string) {
	const db = await getDb();
	const labels = db.collection<UserLabel>('user_labels');
	if (!name) {
		await labels.deleteOne({ _id: userId });
		return;
	}
	await labels.updateOne({ _id: userId }, { $set: { name } }, { upsert: true });
}
