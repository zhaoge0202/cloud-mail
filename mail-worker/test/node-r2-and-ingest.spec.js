import { beforeEach, describe, expect, test, vi } from 'vitest';

const { kvGet } = vi.hoisted(() => ({ kvGet: vi.fn() }));

vi.mock('../src/service/s3-service.js', () => ({ default: {} }));
vi.mock('../src/service/setting-service.js', () => ({
	default: {
		query: vi.fn(async () => ({})),
	},
}));
vi.mock('../src/service/kv-obj-service.js', () => ({
	default: {
		getObj: kvGet,
	},
}));

import r2Service, { isAllowedPublicObjectKey } from '../src/service/r2-service.js';
import settingService from '../src/service/setting-service.js';
import { dbInit } from '../src/init/init.js';

describe('public object key allowlist', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	test('allows only attachments/ and static/ keys without traversal', () => {
		expect(isAllowedPublicObjectKey('attachments/abc123.png')).toBe(true);
		expect(isAllowedPublicObjectKey('static/background/bg.jpg')).toBe(true);

		expect(isAllowedPublicObjectKey('')).toBe(false);
		expect(isAllowedPublicObjectKey(null)).toBe(false);
		expect(isAllowedPublicObjectKey('setting:')).toBe(false);
		expect(isAllowedPublicObjectKey('public_key:')).toBe(false);
		expect(isAllowedPublicObjectKey('auth-uid:1')).toBe(false);
		expect(isAllowedPublicObjectKey('inbound_api_keys')).toBe(false);
		expect(isAllowedPublicObjectKey('attachments/../setting:')).toBe(false);
		expect(isAllowedPublicObjectKey('attachments/%2e%2e/setting:')).toBe(false);
		expect(isAllowedPublicObjectKey('static\\..\\setting:')).toBe(false);
		expect(isAllowedPublicObjectKey('attachments/%E0%A4%A')).toBe(false);
	});

	test('toObjResp returns null before querying settings or KV for disallowed keys', async () => {
		const resp = await r2Service.toObjResp({ env: {} }, 'setting:');
		expect(resp).toBeNull();
		expect(settingService.query).not.toHaveBeenCalled();
		expect(kvGet).not.toHaveBeenCalled();
	});

	test('init no longer defines the 5 dropped low-value email indexes', () => {
		const source = dbInit.v3_2DB.toString() + dbInit.intDB.toString();
		for (const indexName of [
			'idx_email_user_id_account_id',
			'idx_email_type_name',
			'idx_email_type_create_time',
			'idx_email_name_nocase',
			'idx_email_subject_nocase',
		]) {
			expect(source).not.toContain(indexName);
		}
	});
});
