/**
 * AI 生成（占位模块）
 *
 * 将来的接入方式（计划）：
 *   前端不直接持有任何模型密钥。这里会向我们自己的后端发起请求，例如
 *     POST https://<api-domain>/v1/outline
 *     body: { input: <用户输入的主题 / 文本 / 文件解析结果>, lang: 'zh-CN' }
 *     headers: { Authorization: 'Bearer <用户登录后的会话令牌>' }
 *   后端负责：鉴权与次数计费、调用大模型、把结果规范化为 Markdown 大纲
 *   （# 中心主题 / ## 分支 / - 要点），然后返回 { markdown: string, remaining: number }。
 *   PDF / 视频等输入会先在后端完成解析与转写，再走同一条生成链路。
 *
 * @param {string|object} input 用户输入（主题、正文或文件描述）
 * @returns {Promise<string>} Markdown 大纲
 */
// eslint-disable-next-line no-unused-vars
export async function generateOutline(input) {
  throw new Error('未接入');
}
