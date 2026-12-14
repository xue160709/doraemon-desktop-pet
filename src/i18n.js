export const languages = {zh:'简体中文', en:'English', ja:'日本語', ko:'한국어'}
export const preference = 'dora-language'
export function resolveLanguage(choice, system) {
  const lang = choice && choice !== 'auto' ? choice : system.toLowerCase().split('-')[0]
  return Object.hasOwn(languages,lang) ? lang : 'en'
}
const phrases = {
  '完全免费':['100% free','完全無料','완전 무료'],
  'GitHub 源码':['GitHub source','GitHub ソース','GitHub 소스'],
  '无法打开浏览器，请复制链接':['Unable to open the browser. Copy the link below.','ブラウザを開けません。リンクをコピーしてください。','브라우저를 열 수 없습니다. 링크를 복사해 주세요.'],
  '免责声明':['Disclaimer','免責事項','면책 안내'],
  '下载、安装和使用均免费。所有动作、表情和功能都无需付费，无内购、无订阅。':['Free to download, install and use. All actions, expressions and features are included. No purchases or subscriptions.','ダウンロード、インストール、利用はすべて無料です。すべての動き・表情・機能を課金や定期購入なしで楽しめます。','다운로드, 설치, 사용 모두 무료입니다. 모든 동작과 표정, 기능을 결제나 구독 없이 이용할 수 있습니다.'],
  '这是非官方的爱好者作品，与哆啦 A 梦的权利人无关联，未经其背书。角色形象和商标归各自权利人所有。':['This unofficial fan project is not affiliated with or endorsed by the rights holders of Doraemon. Characters and trademarks belong to their respective owners.','本アプリは非公式のファン作品です。ドラえもんの権利者とは関係がなく、公認も受けていません。キャラクターや商標の権利は各権利者に帰属します。','이 앱은 비공식 팬 작품으로 도라에몽 권리자와 관련이 없으며 공식 승인을 받지 않았습니다. 캐릭터와 상표에 대한 권리는 각 권리자에게 있습니다.'],
  '原创代码采用 MIT 许可，按现状提供，不作任何担保。':['Original code is available under the MIT License, as is, without warranty.','オリジナルコードは MIT ライセンスの下で、現状のまま無保証で提供されます。','자체 작성한 코드는 MIT 라이선스에 따라 별도의 보증 없이 있는 그대로 제공됩니다.'],
  '知道了':['Got it','閉じる','확인'],
  '哆啦 A 梦':['Doraemon','ドラえもん','도라에몽'],
  '语言':['Language','言語','언어'],
  '跟随系统':['System default','システム設定','시스템 설정'],
  '打开动作面板':['Open actions','アクションを開く','동작 패널 열기'],
  '随机做个动作':['Random action','ランダムに動く','무작위 동작'],
  '睡觉 / 叫醒':['Sleep / Wake up','寝かせる / 起こす','재우기 / 깨우기'],
  '隐藏 / 显示桌宠':['Hide / Show pet','隠す / 表示する','숨기기 / 보이기'],
  '退出哆啦 A 梦':['Quit Doraemon','ドラえもんを終了','도라에몽 종료'],
  '桌宠设置':['Settings','設定','설정'],
  '收起面板':['Close panel','閉じる','패널 닫기'],
  '动作':['Actions','動き','동작'],
  '表情':['Faces','表情','표정'],
  '随机动作':['Random action','ランダム再生','무작위 동작'],
  '随机':['Shuffle','ランダム','무작위'],
  '跟随动作表情':['Match face to action','動きに合わせる','동작에 맞춰 표정 변경'],
  '跟随动作':['Auto face','自動','자동 표정'],
  '选择分类':['Category','カテゴリー','분류 선택'],
  '桌宠大小':['Pet size','サイズ','크기'],
  '小':['S','小','소'],'中':['M','中','중'],'大':['L','大','대'],'超大':['XL','特大','특대'],
  '相对大档':['Scale vs. L','大サイズ比','대형 대비'],
  ' 倍':['×','倍','배'],
  '自由活动':['Idle actions','自動アクション','자유 행동'],
  '空闲时偶尔做个小动作':['Move occasionally when idle','待機中にときどき動きます','가만히 있을 때 가끔 움직여요'],
  '视线跟随':['Follow cursor','視線追従','시선 따라가기'],
  '看向鼠标所在的方向':['Look toward the pointer','マウスポインターを目で追います','마우스 포인터를 바라봐요'],
  '铃铛声音':['Bell sound','鈴の音','방울 소리'],
  '点一下铃铛，听听它的声音':['Click the bell to ring it','鈴をクリックすると鳴ります','방울을 누르면 소리가 나요'],
  '互动特效':['Effects','エフェクト','상호작용 효과'],
  '显示爱心、音符和星光':['Show hearts, notes and stars','ハートや音符、星を表示します','하트와 음표, 별을 표시해요'],
  '点鼻子打喷嚏，摸肚子哈哈笑。双击跳跃，拖动换位置，右键打开面板。':['Tap the nose to sneeze or belly to laugh. Double-click to jump, drag to move, right-click for actions.','鼻でくしゃみ、お腹で大笑い。ダブルクリックでジャンプ、ドラッグで移動、右クリックでパネルを開きます。','코를 누르면 재채기하고 배를 누르면 웃어요. 두 번 클릭하면 점프하고, 드래그하면 이동해요. 우클릭으로 패널을 열어요.'],
  '回到右下角':['Move to bottom right','右下に戻す','오른쪽 아래로'],
  '退出桌宠':['Quit','終了','종료'],
  '睡一会儿':['Sleep','おやすみ','재우기'],
  '播放':['Play','再生','재생'],
  '下一个动作':['Next action','次の動き','다음 동작'],
  '停止动作':['Stop','停止','정지'],
  '从头连播全部动作':['Play all actions','最初からすべて再生','처음부터 모두 재생'],
  '连播全部':['Play all','すべて再生','모두 재생'],
  ' 秒':[' s','秒','초'],
  ' · 再点一次取消':[' · Click again to clear',' · もう一度クリックで解除',' · 다시 누르면 해제'],
  '陪着你':['By your side','そばにいるよ','함께 있어요'],
  '睡着了':['Sleeping','お昼寝中','자는 중'],
  '被抱起来了':['Picked up','抱っこ中','안겨 있어요'],
  '正在准备…':['Loading…','準備中…','준비 중…'],
  '已暂停':['Paused','一時停止中','일시 정지'],
  '取消连播':['Stop autoplay','連続再生を解除','연속 재생 해제'],
  '暂停':['Pause','一時停止','일시 정지'],
  '叫醒':['Wake up','起こす','깨우기'],'叫醒它':['Wake up','起こす','깨우기'],
  '返回面板':['Back','戻る','뒤로'],
  '摸摸头，右键打开面板':['Right-click for actions','右クリックで開く','우클릭으로 열기'],
  '模型加载失败':['Model failed to load','モデルを読み込めません','모델 로드 실패'],
  '重新载入':['Retry','再読み込み','다시 시도'],
  '点击角色互动，双击跳跃，拖动移动，右键打开动作面板':['Click to interact, double-click to jump, drag to move, right-click for actions','クリックで遊ぶ、ダブルクリックでジャンプ、ドラッグで移動、右クリックでパネルを開く','클릭하여 놀기, 더블 클릭으로 점프, 드래그로 이동, 우클릭으로 동작 패널 열기']
}
export function translate(lang,key) {
  if(lang==='zh') return key
  const value=phrases[key]?.[['en','ja','ko'].indexOf(lang)]
  if(!value) throw new Error('Missing translation: '+key)
  return value
}
export const catalogs = {
  en: [
    'Jump|Stomp|Sprint|Star jump|Kick|Balance|Spin|Dance|Bow|Blow a kiss|Shrug|Laugh|Sneeze|Startle|Tear up|Storytime|Wave|Nod|Cheer|March|Look around|Wink|Shake head|Yawn|Jolt awake|Exhale|Shy dodge|Peek|Chin up|Whistle|Sulky turn|Moved',
    'Joy|Smile|Grin|Wink|Surprise|Anger|Hurt|Sleepy|Curious|Giggle|Doze|Pout|Hopeful|Daydream|Alert|Puzzled|Proud|Shy|Kiss|Smirk|Side glance|Bliss|Whistle|Beam|Fear|Sob|Sulky|Worried|Disgust|Speechless|Touched|Relieved',
    'Active|Social|Daily|Moods','Basics|Moods|Playful|Feelings'
  ],
  ja: [
    'ジャンプ|地団駄|ダッシュ|開脚跳び|前蹴り|片足立ち|ターン|ダンス|おじぎ|投げキス|肩すくめ|大笑い|くしゃみ|びっくり|涙ぐむ|お話し|手を振る|うなずく|ばんざい|足踏み|きょろきょろ|ウインク|首を振る|あくび|はっと起きる|ほっと一息|照れ隠し|のぞき込む|得意げ|口笛|そっぽ向き|感涙',
    '大喜び|ほほえみ|にっこり|ウインク|驚き|怒り|しょんぼり|眠い|興味津々|くすくす|うとうと|口をとがらす|わくわく|ぼんやり|警戒|はてな|得意げ|照れ|投げキス|にやり|ちら見|うっとり|口笛|満面の笑み|おびえ|大泣き|ぷくっと|心配|嫌そう|絶句|感動|安心',
    '元気|ふれあい|日常|しぐさ','基本|しぐさ|おちゃめ|感情'
  ],
  ko: [
    '제자리 점프|발 구르기|달리기|팔 벌려 뛰기|앞차기|한 발 서기|빙글 돌기|춤추기|인사하기|손키스|어깨 으쓱|깔깔 웃기|재채기|깜짝 놀라기|눈물 흘리기|이야기하기|손 흔들기|끄덕이기|환호하기|제자리 걷기|두리번두리번|윙크하기|고개 젓기|하품하기|깜짝 깨기|한숨 돌리기|수줍게 피하기|들여다보기|턱 들기|휘파람|토라지기|감동의 눈물',
    '기쁨|미소|눈웃음|윙크|놀람|화남|서러움|졸림|호기심|키득키득|꾸벅꾸벅|삐죽|기대|멍하니|경계|의아함|으쓱|수줍음|손키스|장난기|곁눈질|황홀함|휘파람|활짝 웃음|공포|엉엉 울기|삐침|걱정|질색|말문 막힘|감동|안도',
    '활동|교감|일상|몸짓','기본|몸짓|장난|감정'
  ]
}
