/* 接頭辞の無い、今あるクラス名の許可リスト（test/pages/class-prefix.test.ts）。キーはページの id、値は空白で区切った名前。
   新しい名前は足さず、接頭辞（class-prefix.ts）を付ける。名前を変えたり使わなくなったりしたら、ここから消す。残すとテストが落ちる */

export const ALLOWED: Readonly<Record<string, string>> = {
  antialias: 'a-fl loupe split',
  'b-tree': 'a-lv ds-ob ds-st m-w',
  bifurcation: 'a-fg a-map ft ft-none ftw lim q quad vh vt zchips zl zmode zoomdrag zrow',
  'binary-heap': 'ds-ob m-w',
  biquad: 'a-coef a-fr a-imp c-a c-b cbar coef egrp lvl o2 pick ptype s-ah stz',
  'chord-progression': 'below by f hit mu o ro',
  clustering: 'a-d a-m a-st acc cell cen cross dash dash2 dot grp line lo max pen ring ring2 small sq sqa tint top',
  colorcode:
    'a-es bl bt cc cseq csw ctab ctw elist en erow m-es m-q no nx ok pal pal-h r-bd r-hit r-ld r-ln r-mk r-no rsvg rz s-sh x',
  convolution: 'a-fq a-h a-x ghost neg op',
  counter: 'blur bt bub bx col7 dis dot ha hb hit hp ht ink ledc mk plate res seg7 sm smj tri wv xp xtal',
  cpu: 'cp-a-cpu cp-a-how cp-a-prog cp-a-snd cp-ah cp-bg cp-bgs cp-bgw cp-big cp-bigl cp-bit cp-blk cp-bsw cp-bt cp-bus cp-busl cp-busn cp-bx cp-cs cp-dot cp-dp cp-dv cp-edm cp-edm2 cp-figw cp-fw cp-grid cp-grp cp-hah cp-hb cp-hbit cp-hbus cp-hg cp-hled cp-hn cp-hrow cp-ht cp-htag cp-htt cp-hw cp-inc cp-irc cp-irk cp-irn cp-lamp cp-lgd cp-ln cp-mini cp-narrow cp-ob cp-obs cp-og cp-opc cp-oph cp-ops cp-plus cp-progs cp-ra cp-rbit cp-rbv cp-rbx cp-rcc cp-rcn cp-row cp-sbar cp-sndl cp-sq cp-sub cp-sw cp-swb cp-swv cp-tag cp-tgb cp-tgd cp-wide cp-wr dash dst fet flash fw na src',
  demosaic: 'a-calc a-img cb cen cn ct fB fG fR use z',
  dictionary: 'ds-ob ds-st',
  doppler: 'a-fq a-lv dash f0l nowd nowl right road sm',
  'electric-guitar':
    'a-fret a-how a-midi a-play a-rig a-tone byp g-amb g-drv g-dyn g-fix g-flt g-mod ls-add ls-dragging ls-drop ls-grip ls-st mn-b mn-g mn-l pick pp-del pp-f pp-h pp-in pp-tools pp-x',
  engine:
    'a-cfg a-eng a-pv a-run a-tq a-wave brk ce ci cut-tag drv drv-fe drv-fu drv-g drv-l drv-s e-bore e-cam e-case e-cav e-cw e-dim e-fin e-gas e-glow e-hi e-lo e-metal e-pipe e-pis e-pivot e-plug e-port e-ring e-rock e-rod e-spark e-spring e-valve e-wall e-web eng engw evm evt hi lb2 lo nar opl opn pub thr thr-c thr-f thr-h thr-k thr-l thr-lk thr-row thr-t',
  'expression-parsing': 'a-expr a-met a-rule diff mv o',
  fft: 'act ax ea eb ew fx-h fx-r gr hs im lead me mj ng note nw q re triv tw twd twl vec vl xl zh',
  fir: 'a-coef a-dsg a-fr a-imp a-z c-a c-b cbar coefs hidew ng ptype spec stz wl wx zp zpt zs zsel zsw zu zz',
  'fm-synth':
    'a-alg a-midi a-play a-wave alg car d-ah d-car d-fb d-fbt d-lv d-m d-op d-out op op-c op-e op-env op-h op-role op-w ops pick tv-bg tv-off',
  'fm-synthesizer':
    'a-midi a-play a-side alg bd c-e c-w c0 c3 c4 c5 c6 c7 chev fy grp ms-fx ms-ln ms-nm ms-vol muted pick sum',
  'focusing-mask':
    'a-gp a-mask a-ray a-scope a-star a-view ax ax2 b1 b2 cfz cfz-t cfzb cx dot1 dot2 e1 e2 foc foc-b foc-h fp fsc gp knob knob-l l1 l2 lens ln mf-drop mf-f mf-n mf-t mf-w mfront mj note ov ov-off pan ray sen src-f sv sv-drop sv-fs sv-msg sv-z t1b t1c tri-v trk zoom',
  gif: 'big e hx-app hx-comment hx-data hx-desc hx-ext hx-gce hx-gct hx-header hx-junk hx-lct hx-lsd hx-mincode hx-sub hx-text hx-trailer k-app k-comment k-data k-desc k-ext k-gce k-gct k-header k-junk k-lct k-lsd k-mincode k-text k-trailer new nw nx tr',
  guitar:
    'a-body a-chd a-midi a-neck a-pk a-play a-room a-wave band chd chd-keys ck ck-s ckb cnx cnx-e cq cv-seg cv-shape est ky mkp neck nkw ny pbtns pick pl-bar sm stw wd',
  halo: 'a-cloud a-cry a-e a-m a-ph a-ray a-s a-sun a-view add fs-cap fs-map fs-p fs-sec fs-v hls hv hv-msg ld ln nofig ph-meta ph-pair ph-pick ph-sim phs popc round v-rate xar xar1 xc xcap xe xf xfe xh xhz xin xn xnone xout xray xs',
  handwriting: 'ar bar blank diff flash k kl nodata p top',
  i2c: 'i2-addr i2-f2 i2-hB i2-hO i2-hZ i2-ls i2-mk i2-sq i2-sq-m i2-sq-m2 i2-sq-s s',
  iir: 'a-coef a-fr a-pz a-tm axl bagrid batab c-a c-b ctab iin m1 m2 mk0 msk mskl mul ng ok oob pm presp pz pzf pzw qtab stz tblw uc zm',
  'image-convolution':
    'a-img a-ker a-mag cen dash grp ibar ic-btn ic-mg ic-msg ic-st ic-stage ic-sw kbox kc kch kg kmeta kov krow kspec kwrap lbl loupe lsum mc med nc ov-img ov-out ov-scan ov-win px rot sm sumline terms z',
  'image-corruption':
    'ic-ctl ic-enc ic-er ic-fr ic-gp ic-info ic-iss ic-mark ic-no ic-pos ic-rd ic-root ic-sd ic-se ic-seg ic-sh ic-src ic-srcb ic-srcl ic-st ic-tri',
  'image-optimizer':
    'a-cand a-img ax best busy done fail fm gd halo i iv iv-st key lim limt o ov p-jpeg p-png p-webp run smooth two zm zw',
  'image-resize': 'a-i a-m a-st file top',
  impact: 'busy lines',
  jjy: 'a-in1 a-in2 a-wave bit opt',
  'jjy-decoder': 'a-flg a-rx a-wave bn ck fmins rg tc-x',
  jpeg: 'a-blk a-file a-img bas bh bs busy cbar cd eob hts hv i iv iv-st jc mcu mx mxw no o ov p0 pb pic segs segw smooth steps sym symw yc ycc z zg zm zr zw zzm zzs zzw',
  kalman:
    'a-err a-fl a-tr k-band k-cart k-cross k-dash k-dot-e k-dot-o k-est k-est-f k-lab k-obs k-obs-f k-pri k-pri-f k-rail k-ruler k-sw-band k-sw-pri k-sw-tru k-tick k-tru k-whl ktw phs scn scn-l t-est t-obs t-pri t-tru vd vh',
  karnaugh: 'dot gb2 k0 k4 k5 k6 k7 lg-gl ov sm v1 v2 warn',
  laplace: 'lap sf',
  lens: 'a-abr a-lens a-map a-rx a-sec a-view ab-t ab-t2 af cr dash far fs-map fs-p fs-v gd gl0 ls-ax ls-g ls-ideal ls-ideal-h ls-lab ls-sen ls-sen-i ls-stop ls-tk lsk lsw lv lv-msg mapw ok rx-src rxt rxw s-C s-F s-d s-e s-g s-h s-r seid sp-airy sp-c sp-d sp-f spec stop v-spp wl-c wl-d wl-f',
  'logic-gates':
    'bus bv cf dot gate gb2 hb hi hov ht hzr lb-s ledc lg-a-ckt lg-a-how lg-a-tc lg-a-tt lg-a-use lg-bench lg-ex lg-foot lg-ghit lg-gl lg-hw lg-hz lg-led lg-mini-bench lg-mini-paper lg-note lg-rp lg-rpi lg-stat lg-sw lg-tinfo lg-tip lg-tip-j lg-tip-v lg-uses lg-xtr mid mis ov replay seq swb swv tn warn wr',
  mandelbrot: 'q',
  'maxwell-demon': 'ar ax bx c0 ce dr e fh ht i-stop no',
  moon: 'a-cal a-moon ag ap apt ax big cal calh dh dot dot3 drk dtrow e earth ecard edl f gr lead legend lh lit ln ln2 ln3 loupe mapbox mbox mfig mhalo mlab mlabs month mt mview note nowbtn nowt orb orb2 orient p pager phrow q rim sea shd sizes sunar tagr tagt tn tri trio3 ts vctl vl vmsg vz x zbox zframe zoomed',
  mp3: 'a-how',
  noise:
    'a-gen a-lfsr a-sg a-sp a-wave cbar cv-sg d-1 d-ah d-c d-fb d-g d-gl d-h d-hit d-n d-new d-o d-v d-x hbar lf-bar lf-poly ref reg tap wv',
  organ:
    'a-midi a-play a-pp a-room a-voice a-wave a-wind band cd-n cd-tabs cdiv cdivs cons cons-h cons-t cpl cst drw ic-v kb-l kb-lt kb-t mkp pick pp-note ppd ppw s-key s-view sdn sdv stop swl vmet wait',
  oscilloscope: 'a-wave cv-xy st1 st2 xyl',
  'passive-combination': 'a-sch best clist clr cr cr-h e empty-c exa exf k m-q m-st s-bd s-sh x xc',
  'pcb-coil':
    'a-dim a-find a-fr best bot busy c3b c3d c3w cflow coil dah dl dot empty-c ex ext fgrid find-note fr-h ib l1 l2 l3 l4 l6 nocur ov pad pcb side term top tr via vpad',
  pendulum:
    'a-ctl a-dr a-pl a-pole a-sc a-se kv l1 l2 ol pd-col pfig pfw pm pushbar rst-sim sc2w sep sp-ax sp-cl sp-ol sp-un wn',
  'pendulum-clock': 'go lens mw',
  piano:
    'a-board a-hit a-kb a-midi a-play a-room a-wave band c3 kb-ag kb-br kb-cur kb-d kb-dmp kb-hl kb-hv kb-note kb-rim kb-rip kb-rips kb-s kb-st kb-v kbc kbd kbw kbx mkp pick sg-bar sg-lg sg-rd sgc sgw up v-vib vib wd',
  'piano-action':
    'a-act a-info a-lab a-reg a-stg a-tip a-tl a-vel ag akb akb-l alab awrap bar bd busy cdot chl damper em f frames ft fth fx-l hammer hold hv jack key len mj mt nm no p-damper p-hammer p-jack p-key p-rep p-whippen push pushh rep rip row stl stl-n str vel velh whippen',
  pid: 'a-riv a-side ld li lp lt lu lv-cur lv-d lv-i lv-p lv-rl lv-th lv-u lv-w lvc pushbar rst-sim rv rvw s-ar wn',
  png: 'a-file a-huf a-img a-row ax best bitrow blk bt busy by cd cr egrid eiv ex fband fmap fsym hufg hv hx-ad hx-bh hx-crc hx-dat hx-len hx-lit hx-mat hx-raw hx-sig hx-typ hx-zh iv iv-st kv lad ladw ldet leg ln ng no ok ovc pal pgrid ptab7 px s segs segw strip sum z',
  'pole-zero':
    'a-coef a-fr a-geo a-imp a-z c-a c-b cont ctab fq geq grab imp lp lz pp psel ptw stw stz uc wa wl z-msg zbar zpl zz',
  'prism-lens': 'del gf nl over ry sep wk',
  'proper-motion': 'on-star pin',
  'qr-code':
    'a-map a-mask alt bar best done e f k lost mk n3 n4 no over p q-bitbox q-bitbox-l q-bits q-blk q-capbar q-caplab q-cells q-chip q-chips q-cnt q-cwbox q-cws q-eq q-exp q-fig q-fmt q-insp q-left q-leg q-map q-mask q-masks q-masks-c q-meter q-meters q-mods q-more q-mrow q-ng q-note q-ok q-out q-pen q-pen-leg q-pill q-pills q-place q-replay q-right q-seg q-segs q-stage q-stagerow q-step q-stepnav q-sub q-sub2 q-tool q-tools q-txt s sc2 soil still x xd z',
  raytracing: 'a-cam a-img a-int a-lig a-ref gllost',
  'red-black-tree': 'ds-ob ds-st m-w',
  regex: 'a-eng a-how a-res a-try g1 na o',
  'relay-logic':
    'arm blade bp bs capg ccn cname cnt coil cref cref2 dot down hfill hitc hlamp hlx iron jn k-b k-g k-r keyb kn kn2 kvv lamp lc ldg lk lref lx mcoil mlb mr mw nm op ov pcap piv pkey pm pring pt ry-a-ckt ry-a-how ry-a-tt ry-bench ry-hint ry-lg ry-lk ry-op ry-sw skey',
  reverb: 'a-ir a-room bands edc faces fh fn late pick right rvw scn scn-l tri vd w-hard w-open w-soft',
  'rolling-shutter': 'a-cam a-img a-sub ax bar',
  shading: 'a-fur a-lig a-lob a-sph a-trm',
  'shepard-tone': 'i-hold i-resume i-stop levels ring',
  solar: 'dk ea lt ma o sun ve',
  'solar-eclipse':
    'a-saros a-sky band dash dk dot evt fbar find fut globew hb hc hc2 inset lbox legend lin lst old par regw sgh sgo sinfo skyw slab slabs smap spw sq srange tile tiles tot vis',
  sort: 'a-alg au nf rg',
  'spatial-audio': 'ah-l ah-r dl le ln pr ri sh src wl',
  spectrum: 'a-fft a-sg a-sp cbar cv-sg hold sg-only st1 st2',
  spi: 'mi mo sp-box sp-dest sp-dot sp-fm sp-fs sp-fw sp-hB sp-hO sp-hZ sp-lm sp-ls sp-on',
  'state-machine': 'ahg ahp go ha hah hit hring hs ht hw2 nc ncl se ss ssc ssn ssr tmr',
  sunrise:
    'sr-facts sr-fi sr-fl sr-fl-clk sr-fl-h sr-fl-st sr-fl-x sr-flb sr-key sr-kpath sr-kpin sr-kref sr-ksun sr-map sr-read sr-sky sr-year',
  'svg-theme-checker': 'a-code a-view cz dk exs grab gut hold ldr lt pane x-a x-cm x-k x-p x-t x-tx x-v',
  temperament:
    'a-chd a-tem ab ax band bl bt bx dir dt dv dvl e ear env envw hn idl k0 k12 kbw lad lamp lbl lc lmp na nf nl nts prb prs right ring rt still tcol tn ttab v3 v5 z1 z2 za zb zh zm zms zp zs',
  'texture-filter': 'a-fl split',
  thunder: 'a-env busy vh',
  tide: 'ar k ld mo pt se',
  transmission: 'brk drv drv-g drv-l drv-s pow spin stop thr thr-f thr-l thr-lk thr-row thr-t thr-v',
  trumpet:
    'a-blow a-inst a-midi a-play a-room a-wave a-z alt amp c3 cell flat lad lba lbb lbl lbl2 lbs lbv lh lhd lr nm pick pq-1 pq-2 pq-3 pq-4 pq0 pq1 pq2 pq3 pq4 pqk rh sharp skip sm std stp t-ar t-cork t-cup t-dim t-gl t-hl t-hole t-jet t-key t-lip t-off t-pearl t-press t-sel t-sh t-silver t-skin t-thin t-tooth t-tube t-tube2 t-wire t-wire-i tnote trow vf vkey vkeys za zb zc zh zh2 zl zlb zplot',
  tuner:
    'a-ins arc auto bar bgd cvl dpan flg fql go hi jp jt lmp lo low mt mt-only ndl ntl ok pre rdo right s20 s50 sb12 sb12-k sbtn sep st-only stp strl strs stt swin tk2 tu zl zone',
  violin:
    'a-body a-bow a-lh a-midi a-play a-room a-tune a-wave bar bs-m bs-n bs-r bs-t bs-v bstat bw-frog bw-ic bw-mid bw-nd bw-tip bwm e f i lb2 lb3 lbbig mkp nd ok p pick s sq track v-ar v-band v-dim v-dima v-ebony v-env v-eye v-f v-ferrule v-frog v-ghost v-grip v-hair v-hair-l v-hair-o v-hole v-maple v-mk v-nut v-on v-plate v-purf v-shape v-sth v-stick v-stick-l v-str v-strc v-tick v-top v-wind v-windl v-wood vbr vf vnote vrow vstop vwrap',
  vvvf: 'p',
  wavelet:
    'a-h8 a-or a-pl a-sl a-st bar bl bx dk done fq h8b h8c h8g hand-only i-go i-st lev mb mi mk note o phs pl2 plf pp run sh-g sl-l sm span st-d st-f st-fl vh w-sw-coi w-sw-f w-sw-h8g w-sw-pn w-sw-pp w-sw-wv wrow wv z',
  'wavelet-denoise': 'a-ab a-pr a-sc bar bl busy cbar cp-only dk key keys phd qz sc2 vh wph wv',
  'white-balance': 'a-cam a-light k',
  'wire-heating': 'air av dd fh fk fw k lim mx ng',
  'z-transform': 'ax bd box c3 ci dot ds dt eqline fill2 gr hint hk hnd ln ng o ok pole stem trail uc ucf wire zt',
};
