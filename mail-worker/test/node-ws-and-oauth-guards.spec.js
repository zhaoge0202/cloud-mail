import { beforeEach, describe, expect, test, vi } from 'vitest';

const { delRun, querySetting } = vi.hoisted(() => ({
	delRun: vi.fn(async () => {}),
	querySetting: vi.fn(),
}));

vi.mock('../src/entity/orm', () => ({
	default: vi.fn(() => ({
		delete: vi.fn(() => ({
			where: vi.fn(() => ({ run: delRun })),
		})),
	})),
}));
vi.mock('../src/service/setting-service', () => ({ default: { query: querySetting } }));
vi.mock('../src/service/user-service', () => ({ default: {} }));
vi.mock('../src/service/login-service', () => ({ default: {} }));

import oauthService from '../src/service/oauth-service.js';
import { notifyMailWsFromContext } from '../src/websocket/notify.js';

describe('WS notify and OAuth cleanup guards', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	test('notifyMailWsFromContext skips DO wakeup when autoRefresh is disabled (1)', () => {
		const getByName = vi.fn(() => ({ notify: vi.fn(async () => {}) }));
		notifyMailWsFromContext(
			{ env: { ws: { getByName } }, get: (k) => (k === 'setting' ? { autoRefresh: 1 } : undefined) },
			{ emailId: 1, userId: 2, accountId: 3 },
		);
		expect(getByName).not.toHaveBeenCalled();
	});

	test('notifyMailWsFromContext sends DO notify when autoRefresh is enabled (2)', () => {
		const notify = vi.fn(async () => {});
		const getByName = vi.fn(() => ({ notify }));
		notifyMailWsFromContext(
			{ env: { ws: { getByName } }, get: (k) => (k === 'setting' ? { autoRefresh: 2 } : undefined) },
			{ emailId: 1, userId: 2, accountId: 3 },
		);
		expect(getByName).toHaveBeenCalledTimes(2);
		expect(notify).toHaveBeenCalledTimes(2);
	});

	test('clearNoBindOathUser skips D1 delete when all OAuth switches are closed', async () => {
		querySetting.mockResolvedValue({ linuxdoSwitch: 1, githubSwitch: 1, googleSwitch: 1 });
		await oauthService.clearNoBindOathUser({ env: {} });
		expect(delRun).not.toHaveBeenCalled();
	});

	test('clearNoBindOathUser executes D1 delete when any OAuth switch is open', async () => {
		querySetting.mockResolvedValue({ linuxdoSwitch: 1, githubSwitch: 0, googleSwitch: 1 });
		await oauthService.clearNoBindOathUser({ env: {} });
		expect(delRun).toHaveBeenCalledTimes(1);
	});
});
