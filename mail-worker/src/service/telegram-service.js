import orm from '../entity/orm';
import email from '../entity/email';
import settingService from './setting-service';
import { eq } from 'drizzle-orm';
import jwtUtils from '../utils/jwt-utils';
import emailMsgTemplate from '../template/email-msg';
import emailTextTemplate from '../template/email-text';
import emailHtmlTemplate from '../template/email-html';
import domainUtils from '../utils/domain-uitls';
import proxyService from './proxy-service';

const TELEGRAM_FALLBACK_URL = 'https://www.cloudflare.com/404';

const telegramService = {

	async getEmailContent(c, params) {
		const { token } = params;

		const result = await jwtUtils.verifyToken(c, token);

		if (!result) {
			return emailTextTemplate('Access denied');
		}

		const emailRow = await orm(c).select().from(email).where(eq(email.emailId, result.emailId)).get();

		if (emailRow) {
			if (emailRow.content) {
				// Telegram 网页预览：外链图改成 /proxy?url=，避免暴露打开者 IP。
				const html = await proxyService.rewriteHtml(c, emailRow.content, emailRow.emailId);
				return emailHtmlTemplate(html || '');
			}
			return emailTextTemplate(emailRow.text || '');
		}

		return emailTextTemplate('The email does not exist');
	},

	async sendEmailToBot(c, emailRow) {
		const { tgBotToken, tgChatId, customDomain, tgMsgTo, tgMsgFrom, tgMsgText } = await settingService.query(c);

		if (!tgBotToken || !tgChatId) {
			return;
		}

		const tgChatIds = tgChatId.split(',').map((item) => item.trim()).filter(Boolean);
		if (tgChatIds.length === 0) {
			return;
		}

		const jwtToken = await jwtUtils.generateToken(c, { emailId: emailRow.emailId });
		const baseUrl = domainUtils.toOssDomain(customDomain);
		const webAppUrl = baseUrl ? `${baseUrl}/api/telegram/getEmail/${jwtToken}` : TELEGRAM_FALLBACK_URL;
		const inlineKeyboard = [
			[
				{
					text: 'View',
					web_app: { url: webAppUrl }
				}
			]
		];

		if (emailRow.code) {
			inlineKeyboard.push([
				{
					text: emailRow.code,
					copy_text: { text: emailRow.code }
				}
			]);
		}

		await Promise.all(tgChatIds.map(async (chatId) => {
			try {
				const res = await fetch(`https://api.telegram.org/bot${tgBotToken}/sendMessage`, {
					method: 'POST',
					headers: {
						'Content-Type': 'application/json'
					},
					body: JSON.stringify({
						chat_id: chatId,
						parse_mode: 'HTML',
						text: emailMsgTemplate(emailRow, tgMsgTo, tgMsgFrom, tgMsgText),
						reply_markup: {
							inline_keyboard: inlineKeyboard
						}
					})
				});
				if (!res.ok) {
					console.error(`转发 Telegram 失败 status: ${res.status} response: ${await res.text()}`);
				}
			} catch (e) {
				console.error('转发 Telegram 失败:', e.message);
			}
		}));
	}
};

export default telegramService;
