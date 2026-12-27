/** ドット絵のサンプル画像。どれも透過色を入れて 8 色まで（符号長が 4 ビットから始まり、辞書の木の根も 8 個までに収まる） */
export interface Sprite {
  art: readonly string[];
  colors: Record<string, string>;
}

/** ロケット。光は左上から */
export const ROCKET: Sprite = {
  art: [
    '.......nn.......',
    '......nrRn......',
    '.....nrrRRn.....',
    '....nrrrRRRn....',
    '....nwwwwggn....',
    '....nwnnnngn....',
    '....nwnwcngn....',
    '....nwnccngn....',
    '....nwnnnngn....',
    '...nnwwwwggnn...',
    '..nrnwwwwggnRn..',
    '.nrrnwwwwggnRRn.',
    '.nrrnrrrRRRnRRn.',
    '.nnn.nryyrn.nnn.',
    '......yyyy......',
    '.......yy.......',
  ],
  colors: { r: 'f0583c', R: 'b8322c', w: 'fffdf6', g: 'b9c6d4', n: '2f4470', c: '6fd0ee', y: 'ffc933' },
};

/** 枝に止まったカワセミ */
export const KINGFISHER: Sprite = {
  art: [
    '........................',
    '...........bbbbb........',
    '.........bbcbcbcb.......',
    '........bcbbcbbcbb......',
    '........bbcbbcbbbbb.....',
    '.kkkkkkkoowkkobwwbb.....',
    '..kkkkkkoookkoowwbb.....',
    '......kkwwoooowwbbb.....',
    '........wwwwwwwbbcb.....',
    '........wwwwoobccbbb....',
    '........ooooooobccbbb...',
    '.......ooooooobbccbcb...',
    '.......oooooobbcbccbbb..',
    '.......oooooobbbbccbcb..',
    '.......ooooooobcbbccbb..',
    '.......Oooooooobbcbccbb.',
    '........OoooooOObbbbccb.',
    '.........OOooooOObbbbcb.',
    '..........OOOOOObbbbbcb.',
    'mmmmmmmmmkkmmkkmmmmbbbb.',
    '.mmmmmmmmmmmmmmmmmmmbbb.',
    '....................bbb.',
    '.....................bb.',
    '........................',
  ],
  colors: { k: '50577a', b: '1769b5', c: '4fd2ea', o: 'f28a30', O: 'b9541e', w: 'fff6e6', m: '7a5236' },
};

/** 座った茶トラの猫 */
export const CAT: Sprite = {
  art: [
    '....kk............kk....',
    '....kok..........kok....',
    '....kpok..kkkk..kopk....',
    '....kppokkoOOokkoppk....',
    '....kpoooooooooooopk....',
    '....koooooOOOOoooook....',
    '...kooooooooooooooook...',
    '...kOOooooooooooooOOk...',
    '...koogkgoooooogkgook...',
    '...kOogkgoooooogkgoOk...',
    '...kooooowwppwwoooook...',
    '....kooowwwkkwwwoook....',
    '.....kkowwwwwwwwokk.....',
    '.......kkkkkkkkkk.......',
    '......kooowwwwoook......',
    '.....kOooowwwwoooOk..kk.',
    '.....koooowwwwooook.kook',
    '....kOOoooowwooooOOkkOOk',
    '....koooookookoooookkook',
    '....kOOoookookoooOOkkook',
    '....koooookookoooookooOk',
    '....koooowkoowkooooooOk.',
    '....kkwwwwkkkkwwwwkkkk..',
    '......kkkk....kkkk......',
  ],
  colors: { k: '5a3a40', o: 'f3a04a', O: 'c5642a', w: 'fff4e2', p: 'ee8f94', g: '4fae6a' },
};
