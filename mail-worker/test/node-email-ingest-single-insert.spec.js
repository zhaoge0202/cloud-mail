import { beforeEach, describe, expect, test, vi } from 'vitest';

const { receive, completeReceive, addAtt, parse, notifyMailWs, notifyMailWsFromContext, querySetting } = vi.hoisted(() => ({
	receive: vi.fn(async (_c, params) => ({ emailId: 42, ...params })),
	completeReceive: vi.fn(async (_c, status, emailId) => ({ emailId, status, isDel: 0 })),
	addAtt: vi.fn(async () => {}),
	parse: vi.fn(),
	notifyMailWs: vi.fn(),
	notifyMailWsFromContext: vi.fn(),
	querySetting: vi.fn(async () => ({
		receive: 0,
		autoRefresh: 1,
		tgBotStatus: 1,
		forwardStatus: 1,
		webhookStatus: 1,
		ruleType: 0,
		r2Domain: '',
		noRecipient: 0,
		aiCode: 1,
		domainList: ['@example.com'],
	})),
}));

vi.mock('postal-mime', () => ({ default: { parse } }));
vi.mock('../src/service/email-service', () => ({ default: { receive, completeReceive } }));
vi.mock('../src/service/account-service', () => ({
	default: { selectByEmailIncludeDel: vi.fn(async () => ({ accountId: 3, userId: 2 })) },
}));
vi.mock('../src/service/setting-service', () => ({
	default: {
		query: querySetting,
	},
}));
vi.mock('../src/service/att-service', () => ({ default: { addAtt } }));
vi.mock('../src/service/role-service', () => ({ default: {} }));
vi.mock('../src/utils/admin-utils', () => ({ default: { isAdmin: () => true } }));
vi.mock('../src/service/user-service', () => ({
	default: { selectByIdIncludeDel: vi.fn(async () => ({ userId: 2, email: 'admin@example.com' })), selectById: vi.fn(async () => ({ userId: 2, email: 'admin@example.com' })) },
}));
vi.mock('../src/service/telegram-service', () => ({ default: { sendEmailToBot: vi.fn() } }));
vi.mock('../src/service/ai-service', () => ({ default: { extractCode: vi.fn(async () => '') } }));
vi.mock('../src/service/webhook-service', () => ({ default: { sendEmail: vi.fn() } }));
vi.mock('../src/service/r2-service', () => ({ default: { hasOSS: vi.fn(async () => true) } }));
vi.mock('../src/websocket/notify', () => ({ notifyMailWs, notifyMailWsFromContext }));
vi.mock('../src/utils/file-utils', () => ({
	default: { getBuffHash: vi.fn(async () => 'hash123'), getExtFileName: vi.fn(() => '.txt') },
}));

import { email } from '../src/email/email.js';
import inboundService from '../src/service/inbound-service.js';

function makeRawStream(text = 'raw') {
	return new ReadableStream({
		start(controller) {
			controller.enqueue(new TextEncoder().encode(text));
			controller.close();
		},
	});
}

describe('email ingest single-INSERT optimization', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	test('email() skips SAVING and completeReceive when there are no attachments', async () => {
		parse.mockResolvedValue({
			from: { address: 'sender@other.com', name: 'Sender' },
			to: [{ address: 'admin@example.com', name: 'Admin' }],
			subject: 'Hello',
			html: '<p>hi</p>',
			text: 'hi',
			attachments: [],
		});

		await email(
			{ from: 'bounce@other.com', to: 'admin@example.com', raw: makeRawStream(), setReject: vi.fn() },
			{},
			{ waitUntil: vi.fn() },
		);

		expect(receive).toHaveBeenCalledTimes(1);
		expect(receive.mock.calls[0][1]).toMatchObject({ isDel: 0, status: 0 });
		expect(addAtt).not.toHaveBeenCalled();
		expect(completeReceive).not.toHaveBeenCalled();
		expect(notifyMailWs).not.toHaveBeenCalled();
	});

	test('email() uses SAVING then completeReceive when attachments exist', async () => {
		parse.mockResolvedValue({
			from: { address: 'sender@other.com', name: 'Sender' },
			to: [{ address: 'admin@example.com', name: 'Admin' }],
			subject: 'With file',
			html: '',
			text: 'hi',
			attachments: [{ filename: 'a.txt', content: new Uint8Array([1, 2, 3]), mimeType: 'text/plain' }],
		});

		await email(
			{ from: 'bounce@other.com', to: 'admin@example.com', raw: makeRawStream(), setReject: vi.fn() },
			{},
			{ waitUntil: vi.fn() },
		);

		expect(receive).toHaveBeenCalledTimes(1);
		expect(receive.mock.calls[0][1]).toMatchObject({ isDel: 1, status: 6 });
		expect(addAtt).toHaveBeenCalledTimes(1);
		expect(completeReceive).toHaveBeenCalledWith({ env: {} }, 0, 42);
	});

	test('inboundService skips SAVING and completeReceive when there are no attachments', async () => {
		await inboundService.processInboundEmail(
			{ env: {} },
			{
				id: 'm1',
				subject: 'Inbound',
				addresses: {
					from: { address: 'sender@other.com', name: 'Sender' },
					to: { address: 'admin@example.com', name: 'Admin' },
				},
				body: { text: 'hello' },
				attachments: [],
			},
		);

		expect(receive).toHaveBeenCalledTimes(1);
		expect(receive.mock.calls[0][1]).toMatchObject({ isDel: 0, status: 0 });
		expect(addAtt).not.toHaveBeenCalled();
		expect(completeReceive).not.toHaveBeenCalled();
		expect(notifyMailWsFromContext).not.toHaveBeenCalled();
	});
});
