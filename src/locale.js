import {preference, resolveLanguage, translate} from './i18n.js'
export const lang=resolveLanguage(localStorage.getItem(preference),navigator.language)
export const t=key=>translate(lang,key)
document.documentElement.lang=lang==='zh'?'zh-CN':lang
document.title=t('哆啦 A 梦')
