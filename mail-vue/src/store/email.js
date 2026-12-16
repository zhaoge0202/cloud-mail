import { defineStore } from 'pinia'
import { EmailUnreadEnum } from '@/enums/email-enum.js'
import { proxyEmailImages, sanitizeEmailHtml } from '@/utils/email-html.js'
import { emailDetail } from '@/request/email.js'

export const useEmailStore = defineStore('email', {
    state: () => ({
        deleteIds: 0,
        starScroll: null,
        emailScroll: null,
        cancelStarEmailId: 0,
        addStarEmailId: 0,
        contentData: {
            email: null,
            delType: null,
            showStar: true,
            showReply: true,
            showUnread: false,
        },
        sendScroll: null,
        detailMap: {},
        detailLoadingMap: {},
        searchParams: {
            text: '',
            type: 'subject',
            startDate: '',
            endDate: '',
        },
    }),
    persist: {
        pick: ['contentData'],
    },
    actions: {
        setSearchParams(params) {
            this.searchParams = {
                ...this.searchParams,
                ...params,
            }
        },
        // 仅拉取轻量摘要列表（full=0），避免每页翻页都二次全量读取整页正文与附件；
        // 点开邮件详情或回复/转发时再按需调用 loadDetail(emailId) 单条补全。
        fetchList(request) {
            return request(0)
        },
        async loadDetail(emailId) {
            const id = Number(emailId)
            if (!id) return null
            if (this.detailMap[id]) {
                return this.detailMap[id]
            }
            if (this.detailLoadingMap[id]) {
                return this.detailLoadingMap[id]
            }
            const task = emailDetail(id).then(detail => {
                if (detail?.emailId) {
                    this.applyFullList([detail])
                    return this.detailMap[id] || detail
                }
                return null
            }).finally(() => {
                delete this.detailLoadingMap[id]
            })
            this.detailLoadingMap[id] = task
            return task
        },
        applyFullList(list) {
            if (!list?.length) return
            const currentId = this.contentData.email?.emailId
            for (const item of list) {
                if (!item?.emailId) continue
                const cloned = { ...item }
                if (cloned.content) {
                    cloned.content = sanitizeEmailHtml(cloned.content)
                    cloned.content = proxyEmailImages(cloned.content, cloned.emailId)
                }
                if (!Array.isArray(cloned.attList)) cloned.attList = []
                // 完整详情可能早于「标已读」返回，避免把本地已读状态盖回未读
                const prev = this.detailMap[cloned.emailId]
                const keepRead = prev?.unread === EmailUnreadEnum.READ
                    || (currentId === cloned.emailId && this.contentData.email?.unread === EmailUnreadEnum.READ)
                if (keepRead) {
                    cloned.unread = EmailUnreadEnum.READ
                }
                this.detailMap[cloned.emailId] = cloned
                if (currentId && cloned.emailId === currentId) {
                    this.contentData.email = cloned
                }
            }
        },
        toContentEmail(email) {
            const id = email?.emailId
            if (id && this.detailMap[id]) {
                return this.detailMap[id]
            }
            return {
                ...email,
                emailId: id || 0,
                content: '',
                text: '',
                attList: [],
                recipient: email?.recipient || '[]',
            }
        },
        markListRead(emailId) {
            const scrolls = [this.emailScroll, this.starScroll, this.sendScroll]
            for (const scroll of scrolls) {
                const list = scroll?.emailList
                if (!list?.length) continue
                const item = list.find(e => e.emailId === emailId)
                if (item) item.unread = EmailUnreadEnum.READ
            }
        },
    },
})
