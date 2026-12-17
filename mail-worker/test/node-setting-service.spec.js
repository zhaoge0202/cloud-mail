import { beforeEach, describe, expect, test, vi } from 'vitest';

const updateRun = vi.fn();
const updateReturning = vi.fn(() => ({ get: updateRun }));
const updateSet = vi.fn(() => ({ returning: updateReturning }));
const update = vi.fn(() => ({ set: updateSet }));

vi.mock('../src/entity/orm.js', () => ({
	default: vi.fn(() => ({ update })),
}));

vi.mock('../src/service/r2-service.js', () => ({ default: {} }));
vi.mock('../src/service/verify-record-service.js', () => ({ default: {} }));
vi.mock('../src/security/user-context.js', () => ({ default: {} }));
vi.mock('../src/init/init.js', () => ({ dbInit: { init: vi.fn() } }));

import settingService, { pickSettingUpdateParams } from '../src/service/setting-service.js';

describe('setting update params', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	test('keeps only persisted setting fields', () => {
		const params = {
			register: 1,
			title: 'Cloud Mail',
			regKey: 0,
			domainList: ['@example.com'],
			regVerifyOpen: true,
			addVerifyOpen: true,
			hasR2: true,
		};

		expect(pickSettingUpdateParams(params)).toEqual({
			register: 1,
			title: 'Cloud Mail',
			regKey: 0,
		});
	});

	test('set skips query and DB write when no effective fields remain', async () => {
		const querySpy = vi.spyOn(settingService, 'query');
		const refreshSpy = vi.spyOn(settingService, 'refresh');
		const c = { env: {} };

		await settingService.set(c, {});
		await settingService.set(c, { unknownField: 'x', hasR2: true });
		await settingService.set(c, { tgBotToken: '123456******' });
		await settingService.set(c, { resendTokens: undefined });

		expect(querySpy).not.toHaveBeenCalled();
		expect(update).not.toHaveBeenCalled();
		expect(refreshSpy).not.toHaveBeenCalled();
	});
});
