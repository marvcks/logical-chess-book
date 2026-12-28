/* =========================================================
   站点全局配置：品牌、赞赏码、免登录反馈收集接口
   ========================================================= */

window.CHESS_SITE_CONFIG = {
  siteName: "拆棋书房",
  siteTagline: "互动国际象棋书库",
  githubRepo: "marvcks/logical-chess-book",
  pollUrl: "https://chess-book-votes.marvcks.workers.dev",
  // GoatCounter 的公开站点名（不含 .goatcounter.com）。留空时不发统计请求。
  goatCounterCode: "marvcks",
  bilibiliUrl: "https://space.bilibili.com/1518154530",

  // 微信赞赏弹窗配置
  sponsor: {
    image: "assets/sponsor.jpg",
    title: "请作者喝杯咖啡",
    subtitle: "每一局交互式拆棋书都需要校对棋谱、整理变例与引擎预计算。如果这个小站对你有帮助，欢迎微信扫码赞赏支持持续更新更多经典棋书！",
    footerNote: "感谢支持本站的开发与维护",
  },

  // 站内免登录反馈收集配置（二选一填入即可生效，均提供免费额度）：
  // 方式 A（推荐）：前往 https://web3forms.com 输入你的邮箱免费获取 access_key，填到下面
  // 方式 B：前往 https://formspree.io 新建表单拿到 https://formspree.io/f/xxxxxx，填到下面
  // 未填写时，提交后会自动提供「一键提交 GitHub Issue」和「复制反馈内容」兜底，不丢失用户意见。
  feedback: {
    web3formsKey: "f6cf46a8-249c-4c99-b4d2-14c02896f85d",
    formspreeEndpoint: "",
  },
};
