// 云服务客户端初始化（小程序专用入口）
const { createMiniProgramWorkBuddyCloud } = require('@tencent-ai/workbuddy-cloud-sdk/miniprogram');
const { createDiagnosticWx } = require('./workbuddy-cloud-diagnostics');

// publicConfig 来自 workbuddy_cloud_service activate 返回，仅这些值可安全写入前端
const publicConfig = {
  endpoint: 'https://mp-api.app.workbuddy.host',
  publishableKey: 'wbpk_7K2Nx4IF4oGWuwjktN3COB_uL6cbbMuRLOWuNaq51vpLHsN6lfoPNw1',
  workBuddyOAuthClientId: 'cb_jq6QyEPkOkJXPcpz0JxS_wbapp_7K2Nx4IF4oGWuwjktN3COB'
};

const cloud = createMiniProgramWorkBuddyCloud({
  endpoint: publicConfig.endpoint,
  publishableKey: publicConfig.publishableKey,
  workBuddyOAuthClientId: publicConfig.workBuddyOAuthClientId,
  wx: createDiagnosticWx(wx)
});

module.exports = { cloud, publicConfig };
