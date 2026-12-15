export function sourceLabel(source,t,short=false) {
  return {codex:'Codex',claude:'Claude Code',antigravity:'Antigravity',deepseek:short?'DeepSeek':'DeepSeek Harness',
    wechat:t('微信'),feishu:t('飞书'),music:t('音乐播放')}[source]
}

export function activityLabel(item,t) {
  if(item.kind==='unread') return item.count>0?t('未读')+' '+item.count:t('有新提醒')
  if(item.kind==='playing') return item.player==='NetEase'?t('网易云音乐'):item.player
  return {question:t('等你回答'),approval:t('请求授权'),working:t('工作中'),finished:t('本轮结束'),
    failed:t('执行异常'),cancelled:t('已中断')}[item.kind]
}
