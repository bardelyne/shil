import { FLIP, SHIL } from './engine.js';

const T = {
  en: {
    tagline: 'Empty your cards. Whoever is left holding them is the Carrier.',
    solo: 'Play against bots', online: 'Play with friends', rules: 'How to play',
    yourName: 'Your name', players: 'Players', start: 'Start', back: 'Back',
    create: 'Open a room', join: 'Join', code: 'Room code', orJoin: 'or join a friend',
    room: 'Room', copy: 'Copy invite link', copied: 'Copied',
    waiting: 'Waiting for the host to start', addBot: 'Add a bot', removeBot: 'Remove a bot',
    needTwo: 'You need at least 2 players', connecting: 'Connecting…',
    onlineNote: 'Send your friends the link, then start when everyone is here.',
    noRoom: 'No room with that code. Check it and try again.', full: 'That room is full.',
    netFail: 'Could not reach the online service. Check your connection and try again.',
    lost: 'The room has closed or the connection was lost.', reconnecting: 'Connection lost. Reconnecting…',
    comeBack: 'Return to your game', gameGone: 'That game has ended.', away: 'Offline, bot playing',
    evAway: n => `${n} lost connection. A bot plays for them`, evHere: n => `${n} is back`,
    you: 'You', bot: 'bot', host: 'host', leave: 'Leave', leaveAsk: 'Leave this game?', stay: 'Stay',
    swapTitle: 'Swap before the start',
    swapHint: 'Drag a card from your hand onto a visible card to trade them, or tap both.',
    handName: 'Your hand', upName: 'Visible cards', downName: 'Hidden cards',
    ready: 'I’m ready', waitReady: 'Waiting for the others',
    yourTurn: 'Your turn', turnOf: n => `${n}’s turn`,
    play: n => (n > 1 ? `Play ${n} cards` : 'Play'), take: n => `Take the pile (${n})`,
    pick: 'Drag or tap a card', blindHint: 'Pick a face-down card and hope',
    noFit: 'Nothing you have fits', targetHint: 'Who takes the pile?', answerHint: n => `${n} used شيل! on you. Answer with yours and pick who takes the pile, or take it.`, answerIt: 'Answer شيل!', answerOf: n => `The pile is heading to ${n}`, evAnswer: n => `Answered with شيل!: ${n}`,
    targetBack: 'Who takes the pile? You can bring back a player who got out.', targetOf: n => `${n} is choosing who takes the pile`,
    anything: 'Anything', orMore: v => `${v} or more`, orLess: '5 or less',
    stock: 'Stock', burned: 'Burned', cards: n => (n === 1 ? '1 card' : `${n} cards`),
    out: 'Out', places: ['1st', '2nd', '3rd', '4th', '5th'], last: 'Loser', seconds: n => `${n}s`,
    evStart: (n, v) => (v === null ? `First turn: ${n}` : `First turn: ${n} · lowest card: ${v}`),
    noDraw: 'You have nothing to draw right now', shilEmpty: 'The pile is empty, so شيل! would be wasted. Throw it again if you mean it.', evWaste: n => `شيل! on an empty pile, nothing happened: ${n}`, log: 'Rounds', noRounds: 'No round has finished yet.', roundN: n => `Round ${n}`,
    race: v => `Fastest to throw a ${v} starts!`, throwIt: v => `Throw the ${v}!`, openHint: v => `You have the lowest card. Throw your ${v}.`,
    evFastest: n => `Fastest: ${n}`, evForgot: (n, c) => `Forgot to draw: ${n} (+${c}). Turn over`,
    evTake: (n, c) => `${n} took ${c} cards`, evBurn: 'Burned!', evFour: 'Four of a kind. Burned!',
    evSkip: n => `Skipped: ${n}`, evReverse: 'Direction reversed', evFlip: 'Bottom to top',
    evShil: (n, c) => `The pile goes to: ${n} (${c})`, evOut: (n, place) => `Out of cards: ${n} (${place})`, evBack: n => `Back in the game: ${n}`,
    evBlindBad: n => `Blind card doesn’t fit: ${n}`,
    overLose: n => `${n} is the Carrier`, overLoseYou: 'You are the Carrier', overWin: 'You got away',
    matchLose: n => `${n} is the Chief Carrier`, matchLoseYou: 'You are the Chief Carrier',
    matchNote: 'Three rounds lost. That settles it.',
    next: 'Next round', newMatch: 'New match', waitHost: 'Waiting for the host',
    losses: 'Rounds lost', lang: 'العربية', sound: 'Sound', close: 'Close',
    r1: 'The goal', r1t: 'Get rid of every card. The last player still holding cards loses the round, and is the Carrier. Lose three rounds and you lose the match.',
    r2: 'The deal', r2t: 'Everyone gets 3 cards face down, 3 face up on top of them, and 3 in hand. Before the start you can trade cards between your hand and your face-up row.',
    r3: 'Your turn', r3t: 'Play a card equal to or higher than the pile. Cards with the same number can go down together. Play moves to the right. Drag a card to the pile, or tap it and press Play. To throw several, tap them all first.',
    r9: 'Who starts', r9t: 'Once everyone is ready, the lowest number in hand is thrown down, and that is the first turn. If several players hold it, the fastest to throw it starts.',
    r10: 'Drawing', r10t: 'After you play, tap the stock to draw back up to 3. You can do it any time until you play again, but nothing reminds you. If you throw another card without having drawn, it stays on the pile, you get 3 cards, and your turn ends.',
    r4: 'Nothing fits?', r4t: 'You take the whole pile, and the next player starts a fresh one.',
    r5: 'The last cards', r5t: 'With the stock and your hand gone, play your face-up cards. After those, pick face-down cards blind. If one doesn’t fit, it goes to your hand along with the pile.',
    r6: 'Four of a kind', r6t: 'Four equal cards in a row burn the pile, no matter who played them. Whoever played the fourth goes again.',
    r7: 'Special cards', r8: 'The deck', r8t: '64 cards: four copies of each of the 16 cards.',
  },
  ar: {
    tagline: 'خلّص كروتك. وآخر واحد تبقى معه الكروت هو الشيّال.',
    solo: 'العب ضد الكمبيوتر', online: 'العب مع أصحابك', rules: 'طريقة اللعب',
    yourName: 'اسمك', players: 'عدد اللاعبين', start: 'ابدأ', back: 'رجوع',
    create: 'افتح غرفة', join: 'ادخل', code: 'رمز الغرفة', orJoin: 'أو ادخل غرفة صاحبك',
    room: 'الغرفة', copy: 'انسخ رابط الدعوة', copied: 'تم النسخ',
    waiting: 'بانتظار صاحب الغرفة يبدأ', addBot: 'أضف كمبيوتر', removeBot: 'احذف كمبيوتر',
    needTwo: 'تحتاج لاعبين على الأقل', connecting: 'جارٍ الاتصال…',
    onlineNote: 'أرسل الرابط لأصحابك، وابدأ إذا اكتمل العدد.',
    noRoom: 'ما فيه غرفة بهذا الرمز. تأكد منه وحاول مرة ثانية.', full: 'الغرفة ممتلئة.',
    netFail: 'تعذّر الاتصال بخدمة اللعب أونلاين. تأكد من الشبكة وحاول مرة ثانية.',
    comeBack: 'ارجع للعبتك', gameGone: 'هذي اللعبة انتهت.', away: 'انقطع، البوت يلعب',
    evAway: n => `انقطع ${n}، والبوت يلعب بداله`, evHere: n => `رجع ${n}`,
    lost: 'انقفلت الغرفة أو انقطع الاتصال.', reconnecting: 'انقطع الاتصال. نحاول نرجع…',
    you: 'أنت', bot: 'كمبيوتر', host: 'صاحب الغرفة', leave: 'خروج', leaveAsk: 'تخرج من اللعبة؟', stay: 'أكمل اللعب',
    swapTitle: 'بدّل قبل البداية',
    handName: 'يدك', upName: 'الكروت المكشوفة', downName: 'الكروت المخفية',
    swapHint: 'جرّ كرتًا من يدك فوق كرت مكشوف لتبديلهما، أو اضغط على الاثنين.',
    ready: 'جاهز', waitReady: 'بانتظار الباقين',
    yourTurn: 'دورك', turnOf: n => `دور ${n}`,
    play: n => (n > 1 ? `العب ${n} كروت` : 'العب'), take: n => `شيل الساحة (${n})`,
    pick: 'جرّ كرتًا أو اضغطه', blindHint: 'اختر كرتًا مقلوبًا وأنت وحظك',
    noFit: 'ما معك كرت مناسب', targetHint: 'مين يشيل الساحة؟', answerHint: n => `${n} لعب عليك شيل! رد بشيل! واختر مين يشيل، أو شيل الساحة.`, answerIt: 'رد بشيل!', answerOf: n => `الساحة رايحة على ${n}`, evAnswer: n => `رد بشيل!: ${n}`,
    targetBack: 'مين يشيل الساحة؟ تقدر ترجّع لاعب خلّص.', targetOf: n => `${n} يختار مين يشيل`,
    anything: 'أي كرت', orMore: v => `${v} أو أعلى`, orLess: '5 أو أقل',
    stock: 'السحب', burned: 'المحروق', cards: n => `الكروت: ${n}`,
    out: 'خلّص', places: ['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس'], last: 'الخاسر', seconds: n => `${n}ث`,
    evStart: (n, v) => (v === null ? `البداية: ${n}` : `البداية: ${n} · أصغر كرت: ${v}`),
    noDraw: 'ما عليك سحب الحين', shilEmpty: 'الساحة فاضية، وشيل! بيروح على الفاضي. ارمه مرة ثانية إذا كنت متأكد.', evWaste: n => `شيل! على ساحة فاضية، ما صار شي: ${n}`, log: 'الجولات', noRounds: 'ما خلصت أي جولة للحين.', roundN: n => `الجولة ${n}`,
    race: v => `أسرع واحد يرمي ${v} يبدأ!`, throwIt: v => `ارمِ ${v}!`, openHint: v => `معك أصغر كرت. ارمِ ${v}.`,
    evFastest: n => `الأسرع: ${n}`, evForgot: (n, c) => `نسي يسحب: ${n} (+${c}). انتهى الدور`,
    evTake: (n, c) => `شال الساحة: ${n} (${c})`, evBurn: 'احترقت الساحة!', evFour: 'أربعة متشابهة. احترقت الساحة!',
    evSkip: n => `تخطّي: ${n}`, evReverse: 'انعكس الاتجاه', evFlip: 'اللي تحت صار فوق',
    evShil: (n, c) => `الساحة راحت على: ${n} (${c})`, evOut: (n, place) => `خلّص كروته: ${n} (${place})`, evBack: n => `رجع للعبة: ${n}`,
    evBlindBad: n => `كرت مقلوب ما يناسب: ${n}`,
    overLose: n => `الشيّال: ${n}`, overLoseYou: 'أنت الشيّال', overWin: 'نجوت',
    matchLose: n => `كبير الشيّالين: ${n}`, matchLoseYou: 'أنت كبير الشيّالين',
    matchNote: 'ثلاث خسارات، وانحسم الأمر.',
    next: 'الجولة التالية', newMatch: 'مباراة جديدة', waitHost: 'بانتظار صاحب الغرفة',
    losses: 'الجولات الخاسرة', lang: 'English', sound: 'الصوت', close: 'إغلاق',
    r1: 'الهدف', r1t: 'تخلّص من كل كروتك. آخر لاعب تبقى معه كروت يخسر الجولة ويصير الشيّال. ومن يخسر ثلاث جولات يخسر المباراة.',
    r2: 'التوزيع', r2t: 'لكل لاعب 3 كروت مقلوبة، وفوقها 3 مكشوفة، و3 في يده. وقبل البداية تقدر تبدّل بين يدك وكروتك المكشوفة.',
    r3: 'دورك', r3t: 'العب كرتًا يساوي رقم الساحة أو أعلى منه. والكروت المتشابهة تنلعب مع بعض. ويمشي الدور لليمين. جرّ الكرت للساحة، أو اضغطه ثم اضغط العب. ولرمي أكثر من كرت، اضغط عليها كلها أول.',
    r9: 'مين يبدأ', r9t: 'إذا صار الكل جاهز، ينرمي أصغر رقم في اليد، وهذا أول دور. وإذا كان مع أكثر من لاعب، يبدأ أسرع واحد يرميه.',
    r10: 'السحب', r10t: 'بعد ما تلعب، اضغط على السحب حتى يرجع في يدك 3. تقدر تسحب في أي وقت قبل ما تلعب مرة ثانية، لكن ما فيه شي يذكّرك. وإذا لعبت كرتًا ثانيًا وأنت ناسي تسحب، يبقى الكرت في الساحة، وتاخذ 3 كروت وينتهي دورك.',
    r4: 'ما معك كرت مناسب؟', r4t: 'تشيل الساحة كلها، واللي بعدك يبدأ ساحة جديدة.',
    r5: 'آخر الكروت', r5t: 'إذا خلص السحب ويدك، العب المكشوفة. وبعدها اختر من المقلوبة على حظك، وإذا طلع الكرت ما يناسب، تاخذه مع الساحة كلها.',
    r6: 'أربعة متشابهة', r6t: 'أربعة كروت متتالية بنفس الرقم تحرق الساحة، مهما كان من لعبها. وصاحب الرابع يلعب مرة ثانية.',
    r7: 'الكروت المميزة', r8: 'الكروت', r8t: '64 كرتًا: أربع نسخ من كل كرت من الـ16.',
  },
};

const CARDS = {
  en: {
    0: ['Zero', 'Goes on anything. The pile drops to 0, so any card can follow.'],
    5: ['Or less', 'Goes on 5 or lower. The next player has to answer with 5 or less.'],
    6: ['Skip', 'Goes on 6 or lower. The next player loses their turn. Each extra 6 skips one more, even you when it comes round.'],
    7: ['Reverse', 'Goes on 7 or lower. Play changes direction. Each extra 7 changes it again. With two players it is just a 7.'],
    8: ['Burn', 'Goes on 8 or lower. The whole pile leaves the game and you play again.'],
    9: ['See-through', 'Goes on 9 or lower. The next player answers the card under it. It counts as 9 when it is alone, on another 9, or brought up by Top-bottom.'],
    [SHIL]: ['Shil!', 'Pick a player to take the whole pile, even one who already got out: they are back in the game. If someone uses it on you, you can answer with your own and pick who takes the pile instead. It leaves the game once used.'],
    [FLIP]: ['Top-bottom', 'Goes on anything. The bottom card of the pile comes to the top.'],
  },
  ar: {
    0: ['صفر', 'ينلعب فوق أي كرت. الساحة تصير 0، واللي بعدك يلعب أي شي.'],
    5: ['أو أقل', 'ينلعب فوق 5 أو أصغر. واللي بعدك لازم يلعب 5 أو أقل.'],
    6: ['تخطّي', 'ينلعب فوق 6 أو أقل. يروح الدور على اللي بعدك. وكل 6 زيادة تتخطى لاعبًا آخر، حتى أنت إذا وصلك الدور.'],
    7: ['عكس', 'ينلعب فوق 7 أو أقل. ينعكس اتجاه اللعب. وكل 7 زيادة تعكسه مرة ثانية. وبين لاعبين اثنين هو 7 عادي.'],
    8: ['حرق', 'ينلعب فوق 8 أو أقل. الساحة كلها تطلع من اللعبة، وتلعب مرة ثانية.'],
    9: ['شفاف', 'ينلعب فوق 9 أو أقل. اللي بعدك يلعب على الكرت اللي تحته. وينحسب 9 إذا كان وحده، أو فوق 9 ثاني، أو طلّعه «فوق تحت».'],
    [SHIL]: ['شيل!', 'اختر لاعبًا يشيل الساحة كلها، حتى لو كان خلّص كروته، فيرجع للعبة. وإذا لعبه أحد عليك، تقدر ترد بشيل! ثاني وتختار مين يشيل بدالك. وبعد استخدامه يطلع من اللعبة.'],
    [FLIP]: ['فوق تحت', 'ينلعب فوق أي كرت. آخر كرت تحت الساحة يصير فوق.'],
  },
};

const read = k => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };
export const store = { read, write };

let lang = read('shil-lang') || ((navigator.language || '').startsWith('ar') ? 'ar' : 'en');

export const getLang = () => lang;
export function setLang(l) {
  lang = l === 'ar' ? 'ar' : 'en';
  write('shil-lang', lang);
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
}
export const t = (key, ...args) => {
  const s = T[lang][key];
  return typeof s === 'function' ? s(...args) : s;
};
export const cardInfo = v => CARDS[lang][v] || null;
export const cardName = v => (CARDS[lang][v] ? CARDS[lang][v][0] : String(v));
export const SPECIALS = [0, 5, 6, 7, 8, 9, SHIL, FLIP];

const BOTS = {
  en: ['Ghoul', 'Ember', 'Raven', 'Omen', 'Cinder', 'Shade'],
  ar: ['غول', 'جمرة', 'غراب', 'شرارة', 'رماد', 'ظل'],
};
export const botNames = () => BOTS[lang];
